import { hasModel, ModelBusyError, ModelError } from "@/lib/ask/model";
import { envValue } from "@/lib/env";
import { writeEntry } from "@/lib/entries-write";
import { ownerAccess } from "@/lib/owner";
import { fetchArticle, readNotes, readPdf, SourceError } from "@/lib/source-text";
import { summarizeSource, type SourceKind } from "@/lib/text-summary";
import { SummaryError } from "@/lib/video-summary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Fetching, one model call and the write have to fit in one request. */
export const maxDuration = 60;

function site(): string {
  return envValue("NEXT_PUBLIC_SITE_URL") ?? "https://kashkouly.vercel.app";
}

function failure(message: string, status: number): Response {
  return Response.json({ kind: "error", message }, { status });
}

/**
 * The other ways into the notebook: an article URL, a PDF, or notes he wrote.
 *
 * Same gate as everything else that writes — his own session, the one account —
 * and the same write path as the video page, so what comes out has the shape
 * the rest of the site already renders.
 */
export async function POST(request: Request): Promise<Response> {
  const gate = await ownerAccess(request);
  if ("error" in gate) return gate.error;

  if (!hasModel()) {
    return failure("مفتاح النموذج مش متظبط على السيرفر، فمش قادر ألخّص.", 503);
  }

  const contentType = request.headers.get("content-type") ?? "";
  const isFile = contentType.includes("multipart/form-data");

  let kind: SourceKind;
  let title = "";
  let text = "";
  let sourceUrl: string | null = null;
  let fallbackSlug = "entry";

  try {
    if (isFile) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return failure("مفيش ملف في الطلب.", 400);
      if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
        return failure("الملف لازم يكون PDF.", 415);
      }
      const pdf = await readPdf(file);
      kind = "pdf";
      title = pdf.title;
      text = pdf.text;
      fallbackSlug = `pdf-${Date.now().toString(36)}`;
    } else {
      const body = (await request.json().catch(() => null)) as
        | { kind?: unknown; url?: unknown; text?: unknown; title?: unknown }
        | null;
      if (!body) return failure("الطلب مش مفهوم.", 400);

      const asked = body.kind === "notes" || body.kind === "article" ? body.kind : null;
      if (!asked) return failure("اختار نوع المصدر الأول.", 400);
      kind = asked;

      if (kind === "article") {
        const url = typeof body.url === "string" ? body.url.trim() : "";
        if (!url) return failure("الصق لينك المقال الأول.", 400);
        if (url.length > 500) return failure("اللينك طويل أوي.", 400);
        const article = await fetchArticle(url);
        title = article.title;
        text = article.text;
        sourceUrl = url;
        fallbackSlug = `article-${Date.now().toString(36)}`;

        // The same link twice must not make two entries.
        const existing = await gate.db
          .from("entries")
          .select("slug, title")
          .eq("source_url", url)
          .maybeSingle();
        const row = existing.data as { slug: string; title: string } | null;
        if (row) {
          return Response.json({
            kind: "exists",
            slug: row.slug,
            title: row.title,
            url: `${site()}/n/${encodeURIComponent(row.slug)}`,
          });
        }
      } else {
        const raw = typeof body.text === "string" ? body.text : "";
        const notes = readNotes(raw, typeof body.title === "string" ? body.title : "");
        title = notes.title;
        text = notes.text;
        fallbackSlug = `notes-${Date.now().toString(36)}`;
      }
    }
  } catch (error) {
    if (error instanceof SourceError) return failure(error.message, error.status);
    console.error("from-source: reading the source failed", error);
    return failure("مش قادر أقرا المصدر ده، جرّب تاني.", 500);
  }

  try {
    const draft = await summarizeSource({ kind, title, text, fallbackSlug });

    const written = await writeEntry(gate.db, {
      slug: draft.slug,
      title: draft.title,
      summary: draft.summary,
      takeaway: draft.takeaway,
      status: "published",
      source_url: sourceUrl,
      source_type: kind === "article" ? "article" : "other",
      tags: draft.tags,
      points: draft.points,
      terms: draft.terms,
      lessons: draft.lessons,
    });
    if (written instanceof Response) return written;

    return Response.json({
      kind: "created",
      source: kind,
      action: written.action,
      slug: written.slug,
      title: draft.title,
      url: `${site()}/n/${encodeURIComponent(written.slug)}`,
      lessons: written.lessons,
      topics: written.topics,
      subtopics: written.subtopics,
      stats: draft.stats,
    });
  } catch (error) {
    if (error instanceof SummaryError) {
      console.error("from-source: summary failed", error.message);
      return failure("النموذج رجّع ملخص مش مكتمل. جرّب تاني، أو ابعت نص أقصر.", 502);
    }
    if (error instanceof ModelBusyError) {
      return failure("النموذج مشغول دلوقتي، جرّب تاني بعد دقيقة.", 503);
    }
    if (error instanceof ModelError) {
      console.error("from-source: model refused", JSON.stringify(error.attempts));
      return failure("النموذج رفض الطلب. جرّب تاني، ولو اتكرر قولي.", 503);
    }
    console.error("from-source failed", error);
    return failure("حصلت مشكلة وأنا بلخّص، جرّب تاني.", 500);
  }
}
