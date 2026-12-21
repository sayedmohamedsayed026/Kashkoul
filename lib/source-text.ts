/**
 * Getting plain text out of the things he actually reads.
 *
 * An article is a URL the server fetches and strips back to words; a PDF is a
 * file the browser sends up and a PDF reader turns into words; notes are
 * already words. Everything past this point is the same: text in, one entry
 * out, through the same write path the video page uses.
 */

export class SourceError extends Error {
  readonly status: number;

  constructor(message: string, status = 422) {
    super(message);
    this.name = "SourceError";
    this.status = status;
  }
}

const MAX_HTML = 3_000_000;
const MAX_PDF_BYTES = 25_000_000;
/**
 * The whole source is kept, not its first slice.
 *
 * This used to cut every source at 60,000 characters, which is 5% of a
 * 462-page book: the summary then covered the first chapter and a half and
 * stopped. What decides how much of a long source is read now is the reader in
 * lib/long-source.ts, which covers all of it in regions instead of throwing
 * the end away. The number below is only a guard against a file so large it
 * would not fit in memory.
 */
const MAX_TEXT = 3_000_000;

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";

/** Chrome the reader does not need and text that would pollute the summary. */
const DROP = /<(script|style|noscript|svg|iframe|form|nav|footer|header|aside|button)\b[\s\S]*?<\/\1>/gi;
const BLOCK = /<\/(p|div|section|article|li|ul|ol|h[1-6]|tr|blockquote|pre|table|figure)>|<br\s*\/?>/gi;

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function toText(html: string): string {
  return decodeEntities(
    html
      .replace(DROP, " ")
      .replace(BLOCK, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function metaContent(html: string, property: string): string {
  const pattern = new RegExp(
    `<meta[^>]+(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']`,
    "i",
  );
  const reversed = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`,
    "i",
  );
  return html.match(pattern)?.[1] ?? html.match(reversed)?.[1] ?? "";
}

export type ArticleText = { title: string; text: string; site: string };

export async function fetchArticle(input: string): Promise<ArticleText> {
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new SourceError("ده مش لينك صحيح. الصق اللينك كامل، من غير مسافات.", 400);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SourceError("اللينك لازم يبدأ بـ http أو https.", 400);
  }

  let response: Response;
  try {
    response = await fetch(parsed.toString(), {
      headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml" },
      redirect: "follow",
      cache: "no-store",
    });
  } catch {
    throw new SourceError("مش قادر أوصل للصفحة دي. اتأكد من اللينك أو جرّب تاني.", 422);
  }

  if (!response.ok) {
    throw new SourceError(
      `الصفحة رجّعت ${response.status}. لو المقال ورا تسجيل دخول، انسخ نصه في تبويب النوتس.`,
      422,
    );
  }

  const type = response.headers.get("content-type") ?? "";
  if (!/html|text/i.test(type)) {
    throw new SourceError("اللينك ده مش صفحة نصية. لو ده ملف PDF نزّله وارفعه في تبويب الـ PDF.", 415);
  }

  const html = (await response.text()).slice(0, MAX_HTML);
  const title =
    decodeEntities(metaContent(html, "og:title") || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim() ||
    parsed.hostname;
  const main =
    html.match(/<article\b[\s\S]*?<\/article>/i)?.[0] ??
    html.match(/<main\b[\s\S]*?<\/main>/i)?.[0] ??
    html;
  const text = toText(main).slice(0, MAX_TEXT);

  if (text.length < 400) {
    throw new SourceError(
      "النص اللي في الصفحة قليل جدًا — غالبًا محتواها بيتحمّل بجافاسكريبت. انسخ النص والصقه في تبويب النوتس.",
      422,
    );
  }

  return { title: title.slice(0, 300), text, site: parsed.hostname };
}

export type PdfText = { title: string; text: string; pages: number };

export async function readPdf(file: File): Promise<PdfText> {
  const buffer = new Uint8Array(await file.arrayBuffer());
  if (buffer.byteLength === 0) throw new SourceError("الملف فاضي.", 400);
  if (buffer.byteLength > MAX_PDF_BYTES) throw new SourceError("الملف أكبر من ٢٥ ميجا.", 413);

  const { extractText, getDocumentProxy } = await import("unpdf");
  let pages: string[];
  let totalPages = 0;
  try {
    const pdf = await getDocumentProxy(buffer);
    const result = await extractText(pdf, { mergePages: false });
    pages = result.text;
    totalPages = result.totalPages;
  } catch {
    throw new SourceError("مش قادر أقرا الـ PDF ده. جرّب ملف تاني.", 422);
  }

  const text = pages
    .join("\n\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (text.length > MAX_TEXT) {
    throw new SourceError("الملف أكبر من إنه يتقرا كله. قسّمه لجزئين وارفع كل جزء لوحده.", 413);
  }

  if (text.length < 300) {
    throw new SourceError(
      "معرفتش أطلع نص من الملف ده — غالبًا صفحاته صور ممسوحة. حوّله لنص الأول أو الصق نصه في النوتس.",
      422,
    );
  }

  const firstLine = text.split("\n").find((line) => line.trim().length > 3) ?? "";
  const title = (firstLine.trim() || file.name.replace(/\.pdf$/i, "")).slice(0, 200);
  return { title, text, pages: totalPages };
}

/** His own notes: no fetching, no stripping, just a size guard. */
export function readNotes(text: string, title: string): { title: string; text: string } {
  const body = text.replace(/\r\n/g, "\n").trim();
  if (body.length > MAX_TEXT) {
    throw new SourceError("النوتس أطول من إنها تتقرا كلها. قسّمها لجزئين.", 413);
  }
  if (body.length < 200) {
    throw new SourceError("النوتس قصيرة جدًا — محتاج على الأقل كام سطر أقدر أشتغل منه.", 400);
  }
  const firstLine = body.split("\n").find((line) => line.trim().length > 3) ?? "نوتس";
  return {
    title: title.trim().slice(0, 200) || firstLine.trim().slice(0, 200),
    text: body,
  };
}
