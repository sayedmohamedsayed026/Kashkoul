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

/** Search over everything a reader might remember, not just the title. */
function haystack(entry: Entry): string {
  return fold(
    [
      entry.title,
      entry.summary,
      entry.takeaway,
      entry.tags.join(" "),
      entry.points.join(" "),
      entry.terms.map((term) => `${term.term} ${term.meaning}`).join(" "),
    ].join(" "),
  );
}

export function filterEntries(entries: Entry[], { q = "", tag = "" }: EntryFilter): Entry[] {
  const needle = fold(q);
  return entries.filter((entry) => {
    if (tag && !entry.tags.includes(tag)) return false;
    if (!needle) return true;
    return haystack(entry).includes(needle);
  });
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
