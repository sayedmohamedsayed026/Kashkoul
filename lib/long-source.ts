import type { DraftNode } from "./video-summary";

/**
 * Reading a whole document instead of the first slice of it.
 *
 * A book is about 850,000 characters. The model account takes 8,000 tokens a
 * minute, which is roughly 65,000 characters, so the whole text cannot go into
 * one request — and the first 60,000 characters are not the book, they are its
 * first chapter and a half. Cutting the text at a fixed length is what made
 * Clean Code come out as four chapters of seventeen.
 *
 * What this file does instead:
 *
 *   1. Every part of the document is represented. The text is cut into regions
 *      that together cover all of it, and every region is read.
 *   2. A region is trimmed to a budget by keeping its headings and a spread of
 *      its paragraphs, so the model gets the shape and the argument of that
 *      region rather than its opening page.
 *   3. Chapters and topics are taken from the source's own structure, and how
 *      many there are grows with the source instead of stopping at a ceiling.
 *
 * Nothing here calls the model: it is text in, text out, so it can be checked
 * on a real book without spending a request.
 */

export type Region = {
  index: number;
  /** Character offsets into the source text. */
  from: number;
  to: number;
};

/** How much of one region is sent to the model. */
export const REGION_CHARS = 20_000;
/**
 * The most regions one document may be read in. Ten is about five minutes of
 * the account's token budget: enough for a book, short enough that he will
 * wait for it.
 */
export const MAX_REGIONS = 10;

/**
 * Cut the document into regions that cover it exactly once, in order.
 *
 * A short source is one region and is read whole. A long one is split into at
 * most `maxRegions` equal parts, so the last chapter gets the same attention
 * as the first.
 */
export function planRegions(length: number, perRegion = REGION_CHARS, maxRegions = MAX_REGIONS): Region[] {
  if (length <= 0) return [];
  const wanted = Math.ceil(length / perRegion);
  const count = Math.max(1, Math.min(wanted, maxRegions));
  const size = Math.ceil(length / count);
  const regions: Region[] = [];
  for (let from = 0; from < length; from += size) {
    regions.push({ index: regions.length, from, to: Math.min(length, from + size) });
  }
  return regions;
}

/** A line that names a part of the source rather than saying something. */
const HEADING = /^\s*(?:(?:chapter|appendix|part|section|lesson)\b|\d{1,2}(?:\.\d{1,2})*\s+\S|[IVX]{1,5}\.\s)/i;

function looksLikeHeading(paragraph: string): boolean {
  const line = paragraph.trim();
  if (line.length === 0 || line.length > 90) return false;
  if (HEADING.test(line)) return true;
  // A short line with no sentence in it is a heading in most books: titles are
  // written without a full stop, prose is not.
  if (/[.؟?!:]$/.test(line)) return false;
  return line.split(/\s+/).length <= 12 && !line.includes("\n");
}

/**
 * The text of one region, trimmed to a budget without losing its structure.
 *
 * Headings are kept first: they are what lets the model name chapters after
 * the source instead of after its own idea of the book. The rest of the budget
 * goes to paragraphs taken at an even stride, which keeps the argument of the
 * region and drops the repetition instead of dropping the ending.
 */
/** A line of dots holding a table of contents together. */
const DOT_LEADER = /\.{4,}|·{4,}/;

/**
 * A PDF gives one line per line, not one paragraph per paragraph. Joining the
 * lines back into paragraphs is what lets the sampler drop a paragraph instead
 * of dropping half a sentence, and what lets a heading be recognised as one.
 */
function reflow(slice: string): string[] {
  const out: string[] = [];
  let buffer = "";

  const flush = () => {
    const text = buffer.trim();
    if (text) out.push(text);
    buffer = "";
  };

  for (const raw of slice.split("\n")) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    // A contents page is a list of chapters that have not been read yet.
    if (DOT_LEADER.test(line)) continue;
    if (looksLikeHeading(line)) {
      flush();
      out.push(line);
      continue;
    }
    buffer = buffer ? `${buffer} ${line}` : line;
    if (/[.!?؟:][\s"'”»)]*$/.test(line) || buffer.length > 600) flush();
  }
  flush();
  return out;
}

export function readRegion(text: string, region: Region, budget = REGION_CHARS): string {
  const slice = text.slice(region.from, region.to).trim();
  if (slice.length <= budget) return reflow(slice).join("\n\n");

  const paragraphs = reflow(slice);
  const headings: { at: number; text: string; chars: number }[] = [];
  const body: { at: number; text: string; chars: number }[] = [];

  paragraphs.forEach((part, at) => {
    const item = { at, text: part.trim(), chars: part.trim().length + 2 };
    if (looksLikeHeading(part)) headings.push(item);
    else body.push(item);
  });

  const chosen = new Map<number, string>();
  let used = 0;

  // Headings first, but never more than a third of the budget: a table of
  // contents on its own explains nothing.
  const headingBudget = Math.floor(budget * 0.35);
  const headingStep = Math.max(1, Math.ceil(headings.reduce((sum, item) => sum + item.chars, 0) / Math.max(1, headingBudget)));
  headings.forEach((item, i) => {
    if (i % headingStep !== 0) return;
    if (used + item.chars > budget) return;
    chosen.set(item.at, item.text);
    used += item.chars;
  });

  // Then the prose, at an even stride through what is left.
  const remaining = budget - used;
  const bodyChars = body.reduce((sum, item) => sum + item.chars, 0);
  if (remaining > 0 && bodyChars > 0) {
    const step = Math.max(1, bodyChars / remaining);
    let carried = 0;
    for (const item of body) {
      carried += item.chars;
      if (carried < step) continue;
      carried -= step;
      if (used + item.chars > budget) break;
      chosen.set(item.at, item.text);
      used += item.chars;
    }
  }

  return [...chosen.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, part]) => part)
    .join("\n\n");
}

/** "الفصل 3:" and "2.1" are added by the page, not by the writer. */
const NUMBERED = [
  /^\s*(?:الفصل|الدرس|الموضوع|الجزء|الباب|القسم)\s*[0-9٠-٩]+(?:\s*[.\-–]\s*[0-9٠-٩]+)?\s*[:：\-–.]\s*/,
  /^\s*[0-9٠-٩]+(?:\.[0-9٠-٩]+)+\s*[:：\-–.)]?\s+/, // "2.1 Title"
  /^\s*[0-9٠-٩]+\s*[:：\-–.)]\s*/, // "3. Title"
];

export function stripNumbering(title: string): string {
  let value = title.trim();
  for (let i = 0; i < 3; i += 1) {
    let changed = false;
    for (const pattern of NUMBERED) {
      if (pattern.test(value)) {
        value = value.replace(pattern, "").trim();
        changed = true;
      }
    }
    if (!changed) break;
  }
  return value;
}

function key(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * The regions' chapters, in the source's order, as one list.
 *
 * Two regions that both open with "Introduction" are one chapter with both
 * parts, not two chapters with the same name. A chapter that appears twice
 * keeps the longer explanation and gains the other's topics.
 */
export function mergeLessons(parts: DraftNode[], cap = 60): DraftNode[] {
  const merged: DraftNode[] = [];
  const seen = new Map<string, DraftNode>();

  for (const part of parts) {
    const title = stripNumbering(part.title);
    if (!title) continue;
    const topics = (part.topics ?? []).map((topic) => ({ ...topic, title: stripNumbering(topic.title) }));
    const node: DraftNode = { title, body: part.body, points: part.points, topics };
    const id = key(title);
    const existing = seen.get(id);
    if (!existing) {
      seen.set(id, node);
      merged.push(node);
      continue;
    }
    if (node.body.length > existing.body.length) existing.body = node.body;
    for (const point of node.points) {
      if (!existing.points.includes(point)) existing.points.push(point);
    }
    const have = new Set((existing.topics ?? []).map((topic) => key(topic.title)));
    for (const topic of topics) {
      if (have.has(key(topic.title))) continue;
      existing.topics = [...(existing.topics ?? []), topic];
    }
  }

  return merged.slice(0, cap);
}

export type SourceKindName = "article" | "pdf" | "notes";

/**
 * What the page calls the source. A PDF is a book when it is long enough to be
 * one: "حاجة تانية" on a 462-page book tells the reader nothing, and the model
 * gets a say because it can tell a slide deck from a novel.
 */
export function sourceTypeFor(kind: SourceKindName, pages: number, said: unknown): string {
  if (kind === "article") return "article";
  const allowed = new Set(["book", "course", "article"]);
  const claimed = typeof said === "string" ? said.trim().toLowerCase() : "";
  if (kind === "pdf") {
    if (allowed.has(claimed)) return claimed;
    return pages >= 50 ? "book" : "article";
  }
  return "other";
}

/**
 * The parts of a book that are not the book.
 *
 * A 460-page PDF spends real tokens on its contents pages, its foreword, its
 * index and on the title of the book repeated at the top of every page. None of
 * that becomes a chapter, and the account's allowance is the scarcest thing in
 * this pipeline, so it is removed before the text is cut into regions.
 *
 * What is removed is named, and what is removed is counted, so a book whose
 * chapters went missing can be told apart from a book that had nothing to
 * remove. Chapter text is never touched: a section is only dropped when its
 * heading is one of the ones below, and a heading only counts when it stands on
 * its own line.
 */
const MATTER = /^(?:contents|table of contents|copyright|dedication|praise for|foreword|preface|acknowledg(?:e)?ments?|references|bibliography|index|about the author|colophon|half[- ]title|title page|also by)\b/i;
const CAPTION = /^(?:figure|table|listing|example|chart|diagram|شكل|جدول)\s*[\dA-Z٠-٩]/i;

export type Cleaning = {
  text: string;
  removed: { matter: number; captions: number; headers: number; contents: number };
};

export function cleanText(text: string): Cleaning {
  const removed = { matter: 0, captions: 0, headers: 0, contents: 0 };
  const lines = text.split("\n");

  // A running header is a line the book prints on every page: short, and the
  // same words again and again. Counting first, deciding second.
  const seen = new Map<string, number>();
  for (const line of lines) {
    const key = line.trim();
    if (key.length < 3 || key.length > 80) continue;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  const repeated = new Set(
    [...seen.entries()].filter(([line, count]) => count >= 8 && !/^\d+$/.test(line)).map(([line]) => line),
  );

  const kept: string[] = [];
  let skipping = false;

  for (const raw of lines) {
    const line = raw.trim();

    // A contents page: dot leaders, or a heading that opens one.
    if (DOT_LEADER.test(line)) {
      removed.contents += 1;
      continue;
    }
    if (/^(?:contents|table of contents)$/i.test(line)) {
      skipping = true;
      removed.matter += 1;
      continue;
    }

    // A chapter heading ends any front or back matter that was being skipped.
    if (skipping) {
      if (looksLikeHeading(line) && !MATTER.test(line)) skipping = false;
      else {
        removed.matter += 1;
        continue;
      }
    }

    if (MATTER.test(line) && looksLikeHeading(line)) {
      skipping = true;
      removed.matter += 1;
      continue;
    }

    if (CAPTION.test(line) && line.length < 160) {
      removed.captions += 1;
      continue;
    }

    if (repeated.has(line)) {
      removed.headers += 1;
      continue;
    }

    kept.push(raw);
  }

  return { text: kept.join("\n"), removed };
}
