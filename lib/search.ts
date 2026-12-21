import type { Entry } from "./types";

/**
 * Fold Arabic so a search for "احاديث" finds "أحاديث", and "مصطلح" matches
 * regardless of harakat. Latin is lowercased. Everything else is left alone.
 */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "") // harakat, dagger alef, tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ئ/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

export type EntryFilter = {
  q?: string;
  tag?: string;
};

/** One part of an entry — a chapter, a topic, a subtopic — flattened for search. */
export type SearchPart = {
  kind: "lesson" | "topic" | "subtopic";
  title: string;
  body: string;
  points: string[];
};

/** Every part of every entry, keyed by entry id. */
export type PartsByEntry = Map<string, SearchPart[]>;

export type SearchHit = {
  entry: Entry;
  score: number;
  /** Where the words were found, when it was not the entry's own fields. */
  part: { label: string; title: string } | null;
};

const PART_LABEL: Record<SearchPart["kind"], string> = {
  lesson: "الفصل",
  topic: "الموضوع",
  subtopic: "الجزء",
};

/** What one mention is worth, by where it was found. A title beats a bullet. */
const WEIGHT = {
  title: 60,
  takeaway: 24,
  summary: 20,
  points: 14,
  terms: 12,
  tags: 12,
  partTitle: 16,
  partBody: 8,
};

/** Ten mentions of a word is not ten times the match. */
const CAP = 4;

function mentions(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let at = haystack.indexOf(needle);
  while (at !== -1 && count < CAP) {
    count += 1;
    at = haystack.indexOf(needle, at + needle.length);
  }
  return count;
}

type Field = { text: string; weight: number };

/** Everything an entry says about itself, folded once. */
function entryFields(entry: Entry): Field[] {
  return [
    { text: fold(entry.title), weight: WEIGHT.title },
    { text: fold(entry.takeaway), weight: WEIGHT.takeaway },
    { text: fold(entry.summary), weight: WEIGHT.summary },
    { text: fold(entry.points.join(" ")), weight: WEIGHT.points },
    { text: fold(entry.terms.map((term) => `${term.term} ${term.meaning}`).join(" ")), weight: WEIGHT.terms },
    { text: fold(entry.tags.join(" ")), weight: WEIGHT.tags },
  ];
}

/**
 * Search over everything a reader might remember — the entry's own fields and
 * the chapters inside it, including their bullets — then order by how well it
 * matched. Ties keep the newest first, which is the order the index already
 * comes in.
 */
export function searchEntries(
  entries: Entry[],
  { q = "", tag = "" }: EntryFilter,
  parts?: PartsByEntry,
): SearchHit[] {
  const needle = fold(q);
  const hits: SearchHit[] = [];

  for (const entry of entries) {
    if (tag && !entry.tags.includes(tag)) continue;
    if (!needle) {
      hits.push({ entry, score: 0, part: null });
      continue;
    }

    let score = 0;
    for (const field of entryFields(entry)) {
      score += mentions(field.text, needle) * field.weight;
    }

    let part: SearchHit["part"] = null;
    for (const node of parts?.get(entry.id) ?? []) {
      const inTitle = mentions(fold(node.title), needle);
      const inBody = mentions(fold(node.body), needle);
      const inPoints = mentions(fold(node.points.join(" ")), needle);
      score += inTitle * WEIGHT.partTitle + (inBody + inPoints) * WEIGHT.partBody;
      if (!part && (inTitle || inBody || inPoints)) {
        part = { label: PART_LABEL[node.kind], title: node.title };
      }
    }

    if (score > 0) hits.push({ entry, score, part });
  }

  return hits.sort(
    (a, b) => b.score - a.score || Date.parse(b.entry.publishedAt) - Date.parse(a.entry.publishedAt),
  );
}

/** The entries alone, for callers that do not care where the words matched. */
export function filterEntries(entries: Entry[], filter: EntryFilter = {}): Entry[] {
  return searchEntries(entries, filter).map((hit) => hit.entry);
}

/** "نتيجتين" reads better than "2 results", and Arabic counts have their own shape. */
export function resultCount(n: number): string {
  if (n === 0) return "مفيش نتايج";
  if (n === 1) return "نتيجة واحدة";
  if (n === 2) return "نتيجتين";
  if (n <= 10) return `${n} نتايج`;
  return `${n} نتيجة`;
}

export function countTags(entries: Entry[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    for (const tag of entry.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
