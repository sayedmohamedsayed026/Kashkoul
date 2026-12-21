import { hasModel, ModelBusyError, ModelError } from "@/lib/ask/model";
import { envValue } from "@/lib/env";
import { writeEntry } from "@/lib/entries-write";
import { chaptersIn, cleanText, mergeLessons, onceOnly, planChapterRegions, readRegion, sourceTypeFor } from "@/lib/long-source";
import { ownerAccess } from "@/lib/owner";
import { fetchArticle, readNotes, readPdf, SourceError } from "@/lib/source-text";
import { summarizeHead, summarizeRegion, type SourceKind } from "@/lib/text-summary";
import { SummaryError, type DraftNode } from "@/lib/video-summary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** One region, one model call and (on the last step) the write. */
export const maxDuration = 60;

function site(): string {
  return envValue("NEXT_PUBLIC_SITE_URL") ?? "https://kashkouly.vercel.app";
}

function failure(message: string, status: number): Response {
  return Response.json({ kind: "error", message }, { status });
}

/** A source, read once: its text, and what the page needs to know about it. */
type Source = {
  kind: SourceKind;
  title: string;
  text: string;
  pages: number;
  sourceUrl: string | null;
};

async function readSource(request: Request): Promise<Source | Response> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return failure("مفيش ملف في الطلب.", 400);
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      return failure("الملف لازم يكون PDF.", 415);
    }
    const pdf = await readPdf(file);
    return { kind: "pdf", title: pdf.title, text: pdf.text, pages: pdf.pages, sourceUrl: null };
  }

  const body = (await request.json().catch(() => null)) as
    | { kind?: unknown; url?: unknown; text?: unknown; title?: unknown }
    | null;
  if (!body) return failure("الطلب مش مفهوم.", 400);

  const asked = body.kind === "notes" || body.kind === "article" ? body.kind : null;
  if (!asked) return failure("اختار نوع المصدر الأول.", 400);

  if (asked === "article") {
    const url = typeof body.url === "string" ? body.url.trim() : "";
    if (!url) return failure("الصق لينك المقال الأول.", 400);
    if (url.length > 500) return failure("اللينك طويل أوي.", 400);
    const article = await fetchArticle(url);
    return { kind: "article", title: article.title, text: article.text, pages: 0, sourceUrl: url };
  }

  const raw = typeof body.text === "string" ? body.text : "";
  const notes = readNotes(raw, typeof body.title === "string" ? body.title : "");
  return { kind: "notes", title: notes.title, text: notes.text, pages: 0, sourceUrl: null };
}

/**
 * The other ways into the notebook: an article URL, a PDF, or notes he wrote.
 *
 * A book is more text than one request can hold, so this route is used three
 * times per entry: once to read the source and say how many regions it came to
 * and what each region's text is; once per region to turn that region into
 * chapters; and once at the end to write the entry from all the chapters.
 *
 * Splitting it this way is what lets the whole document be read. One request
 * per region also keeps every request short, so a book is not a request that
 * runs until it is killed.
 */
export async function POST(request: Request): Promise<Response> {
  const gate = await ownerAccess(request);
  if ("error" in gate) return gate.error;

  if (!hasModel()) {
    return failure("مفتاح النموذج مش متظبط على السيرفر، فمش قادر ألخّص.", 503);
  }

  const contentType = request.headers.get("content-type") ?? "";
  let payload: Record<string, unknown> = {};
  if (!contentType.includes("multipart/form-data")) {
    payload = ((await request.clone().json().catch(() => null)) ?? {}) as Record<string, unknown>;
  }
  const mode = payload.mode === "region" || payload.mode === "finish" ? payload.mode : "plan";

  try {
    if (mode === "plan") {
      const source = await readSource(request);
      if (source instanceof Response) return source;

      if (source.kind === "article" && source.sourceUrl) {
        const existing = await gate.db
          .from("entries")
          .select("slug, title")
          .eq("source_url", source.sourceUrl)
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
      }

      // The contents pages, the foreword, the index and the running headers are
      // not chapters, and the allowance is the scarcest thing here.
      const cleaned = cleanText(source.text);
      const regions = planChapterRegions(cleaned.text);
      return Response.json({
        kind: "plan",
        source: source.kind,
        title: source.title,
        pages: source.pages,
        sourceUrl: source.sourceUrl,
        total: regions.length,
        chars: cleaned.text.length,
        removed: cleaned.removed,
        regions: regions.map((region) => ({
          index: region.index,
          text: readRegion(cleaned.text, region),
          chapters: chaptersIn(cleaned.text, region),
        })),
      });
    }

    if (mode === "region") {
      const kind = (payload.kind === "pdf" || payload.kind === "notes" || payload.kind === "article"
        ? payload.kind
        : "article") as SourceKind;
      const text = typeof payload.text === "string" ? payload.text : "";
      const index = typeof payload.index === "number" ? payload.index : 0;
      const total = typeof payload.total === "number" ? payload.total : 1;
      if (text.trim().length < 40) return failure("الجزء ده فاضي، جرّب تاني.", 400);

      const draft = await summarizeRegion({
        kind,
        title: typeof payload.title === "string" ? payload.title : "",
        text,
        index,
        total,
        chapters: Array.isArray(payload.chapters)
          ? payload.chapters.filter((item): item is string => typeof item === "string").slice(0, 12)
          : [],
      });
      return Response.json({ kind: "region", index, lessons: draft.lessons, stats: draft.stats });
    }

    // finish: the chapters from every region, in the source's order.
    const kind = (payload.kind === "pdf" || payload.kind === "notes" || payload.kind === "article"
      ? payload.kind
      : "article") as SourceKind;
    const lessons = Array.isArray(payload.lessons) ? (payload.lessons as DraftNode[]) : [];
    if (lessons.length === 0) return failure("مفيش فصول اتكتبت، جرّب تاني.", 400);

    const merged = mergeLessons(lessons);
    if (merged.length === 0) return failure("مفيش فصول اتكتبت، جرّب تاني.", 400);

    const pages = typeof payload.pages === "number" ? payload.pages : 0;
    const sourceTitle = typeof payload.title === "string" ? payload.title : "";
    const excerpt = typeof payload.excerpt === "string" ? payload.excerpt : "";

    const head = await summarizeHead({ kind, title: sourceTitle, pages, lessons: merged, excerpt });

    const slug = typeof payload.slug === "string" && payload.slug.trim().length > 0
      ? payload.slug.trim()
      : head.slug;
    const sourceUrl = typeof payload.sourceUrl === "string" && payload.sourceUrl.length > 0
      ? payload.sourceUrl
      : null;

    const written = await writeEntry(gate.db, {
      slug,
      title: onceOnly(head.title, sourceTitle),
      summary: head.summary,
      takeaway: head.takeaway,
      status: "published",
      source_url: sourceUrl,
      source_type: sourceTypeFor(kind, pages, head.sourceType),
      tags: head.tags,
      points: head.points,
      terms: head.terms,
      lessons: merged,
    });
    if (written instanceof Response) return written;

    return Response.json({
      kind: "created",
      source: kind,
      action: written.action,
      slug: written.slug,
      title: head.title,
      url: `${site()}/n/${encodeURIComponent(written.slug)}`,
      lessons: written.lessons,
      topics: written.topics,
      subtopics: written.subtopics,
      sourceType: sourceTypeFor(kind, pages, head.sourceType),
    });
  } catch (error) {
    if (error instanceof SourceError) return failure(error.message, error.status);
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
