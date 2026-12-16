import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { hasModel, ModelBusyError, ModelError } from "@/lib/ask/model";
import { envValue } from "@/lib/env";
import { writeEntry } from "@/lib/entries-write";
import { viewerFromRequest } from "@/lib/tracker-auth";
import { measure, summarizeVideo, SummaryError, type DraftStats } from "@/lib/video-summary";
import {
  clock,
  fetchMeta,
  fetchTranscript,
  NoTranscriptError,
  parseVideoId,
  watchUrl,
  type VideoMeta,
} from "@/lib/youtube";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** A long transcript, one model call, and the write have to fit in one request. */
export const maxDuration = 60;

/** Past this the transcript is mostly ads and small talk; refuse and say why. */
const MAX_SECONDS = 5 * 60 * 60;

/**
 * The door is his own session, not a shared secret.
 *
 * The app has no admin gate: entries are written by the service key held on the
 * server, and the only account that exists is the tracker's, which the database
 * refuses to duplicate. So the caller must be signed in, and must be that one
 * account. Nobody anonymous can spend model calls or write rows.
 */
async function owner(request: Request, admin: SupabaseClient): Promise<boolean> {
  const auth = await viewerFromRequest(request);
  if (!auth) return false;

  const { data } = await admin
    .from("tracker_config")
    .select("owner_email")
    .maybeSingle();
  const configured = (data as { owner_email?: string } | null)?.owner_email?.trim().toLowerCase();
  if (!configured) return true; // no owner recorded yet: the only account is still his
  return (auth.viewer.email ?? "").trim().toLowerCase() === configured;
}

/** One summarising run per video at a time, so a double click cannot pay twice. */
const inFlight = new Map<string, number>();

function busy(id: string): boolean {
  const started = inFlight.get(id);
  if (started === undefined) return false;
  if (Date.now() - started > 3 * 60 * 1000) {
    inFlight.delete(id);
    return false;
  }
  return true;
}

function site(): string {
  return envValue("NEXT_PUBLIC_SITE_URL") ?? "https://kashkouly.vercel.app";
}

export async function POST(request: Request): Promise<Response> {
  const url = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    return Response.json(
      { kind: "error", message: "السيرفر مش متظبط: مفتاح قاعدة البيانات ناقص." },
      { status: 503 },
    );
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (!(await owner(request, admin))) {
    return Response.json(
      { kind: "unauthorized", message: "الصفحة دي محتاجة دخول بحسابك." },
      { status: 401 },
    );
  }

  let body: { url?: unknown; preview?: unknown; refresh?: unknown };
  try {
    body = (await request.json()) as { url?: unknown; preview?: unknown; refresh?: unknown };
  } catch {
    return Response.json({ kind: "error", message: "الطلب مش مفهوم." }, { status: 400 });
  }

  const pasted = typeof body.url === "string" ? body.url.trim() : "";
  if (pasted.length === 0 || pasted.length > 500) {
    return Response.json(
      { kind: "bad-url", message: "الصق لينك يوتيوب في الخانة الأول." },
      { status: 400 },
    );
  }

  const id = parseVideoId(pasted);
  if (!id) {
    return Response.json(
      { kind: "bad-url", message: "ده مش لينك يوتيوب. جرّب لينك زي youtube.com/watch?v=…" },
      { status: 400 },
    );
  }

  if (!hasModel()) {
    return Response.json(
      { kind: "error", message: "مفتاح النموذج مش متظبط على السيرفر، فمش قادر ألخّص." },
      { status: 503 },
    );
  }

  // `preview` answers with the draft and writes nothing: the way to look at a
  // summary before it becomes an entry. `refresh` re-summarises a video that is
  // already in the notebook and updates that entry instead of refusing.
  const preview = body.preview === true;
  const refresh = body.refresh === true;

  // Same video twice must not make two entries. The link is the identity: every
  // YouTube URL form carries the same eleven-character id, and that id is what
  // the entry's source_url was written with.
  const existing = await admin
    .from("entries")
    .select("slug, title, source_url")
    .like("source_url", `%${id}%`)
    .limit(5);

  let existingSlug: string | null = null;
  if (!existing.error) {
    const match = (existing.data ?? []).find((row) => {
      const stored = (row as { source_url?: string | null }).source_url ?? "";
      return parseVideoId(stored) === id;
    }) as { slug: string; title: string } | undefined;
    if (match) {
      existingSlug = match.slug;
      if (!refresh && !preview) {
        return Response.json({
          kind: "exists",
          slug: match.slug,
          title: match.title,
          url: `${site()}/n/${encodeURIComponent(match.slug)}`,
        });
      }
    }
  }

  if (busy(id)) {
    return Response.json(
      { kind: "busy", message: "الفيديو ده بيتلخّص دلوقتي، استنى ثانية." },
      { status: 409 },
    );
  }

  inFlight.set(id, Date.now());
  try {
    const meta: VideoMeta = await fetchMeta(id);
    if (!meta.title) {
      return Response.json(
        { kind: "bad-url", message: "يوتيوب مش عارف الفيديو ده. اتأكد إنه شغال ومش خاص." },
        { status: 404 },
      );
    }

    let transcript;
    try {
      transcript = await fetchTranscript(id);
    } catch (error) {
      if (error instanceof NoTranscriptError) {
        const blocked = error.failure.reason === "blocked";
        return Response.json(
          {
            kind: "no-transcript",
            title: meta.title,
            channel: meta.channel,
            message: blocked
              ? "يوتيوب رافض يدّي الترجمة للسيرفر دلوقتي (بيطلب تسجيل دخول). المشكلة في يوتيوب مش في اللينك."
              : "الفيديو ده مفيهوش ترجمة، فمفيش حاجة ألخّصها منه.",
          },
          { status: 422 },
        );
      }
      throw error;
    }

    const duration = meta.durationSeconds ?? transcript.durationSeconds;
    if (duration && duration > MAX_SECONDS) {
      return Response.json(
        {
          kind: "too-long",
          message: `الفيديو ${clock(duration)}، وأقصى طول بلخّصه ٥ ساعات.`,
        },
        { status: 422 },
      );
    }

    const draft = await summarizeVideo(meta, transcript);
    const stats: DraftStats = measure(draft.lessons as never);

    if (preview) {
      return Response.json({ kind: "preview", slug: draft.slug, title: draft.title, stats, draft });
    }

    const written = await writeEntry(admin, {
      // Refreshing keeps the address the entry already has, so every link to it
      // keeps working.
      slug: refresh && existingSlug ? existingSlug : draft.slug,
      title: draft.title,
      summary: draft.summary,
      takeaway: draft.takeaway,
      status: "published",
      source_url: watchUrl(id),
      source_type: "video",
      tags: draft.tags,
      points: draft.points,
      terms: draft.terms,
      lessons: draft.lessons,
    });
    if (written instanceof Response) return written;

    return Response.json({
      kind: "created",
      action: written.action,
      slug: written.slug,
      title: draft.title,
      url: `${site()}/n/${encodeURIComponent(written.slug)}`,
      channel: meta.channel,
      minutes: duration ? Math.round(duration / 60) : null,
      lessons: written.lessons,
      topics: written.topics,
      subtopics: written.subtopics,
      stats,
      transcriptMinutes: transcript.durationSeconds
        ? Math.round(transcript.durationSeconds / 60)
        : null,
    });
  } catch (error) {
    if (error instanceof SummaryError) {
      console.error("from-video: summary failed", error.message);
      return Response.json(
        { kind: "error", message: "النموذج رجّع ملخص مش مكتمل. جرّب تاني." },
        { status: 502 },
      );
    }
    if (error instanceof ModelBusyError) {
      return Response.json(
        { kind: "error", message: "النموذج مشغول دلوقتي، جرّب تاني بعد دقيقة." },
        { status: 503 },
      );
    }
    if (error instanceof ModelError) {
      console.error("from-video: model refused", JSON.stringify(error.attempts));
      return Response.json(
        { kind: "error", message: "النموذج رفض الطلب. جرّب تاني، ولو اتكرر قولي." },
        { status: 503 },
      );
    }
    console.error("from-video failed", error);
    return Response.json(
      { kind: "error", message: "حصلت مشكلة وأنا بلخّص، جرّب تاني." },
      { status: 500 },
    );
  } finally {
    inFlight.delete(id);
  }
}
