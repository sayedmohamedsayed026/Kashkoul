import type { PartsByEntry, SearchPart } from "./search";
import type { Entry } from "./types";

/**
 * The review surface: four cards a day, drawn from the entries that have gone
 * longest without being looked at.
 *
 * The state is one small object per entry — when it is next due, how long the
 * gap is, and how many times it has been seen. "فاكره" doubles the gap; "نسيته"
 * puts it back at one day, so the thing he forgot is the thing he sees next.
 */

export type ReviewState = {
  reviews: number;
  intervalDays: number;
  lastReviewedAt: string;
  dueAt: string;
};

export type ReviewStore = Record<string, ReviewState>;

export type ReviewResult = "known" | "forgotten";

export type ReviewCard = {
  slug: string;
  title: string;
  label: string;
  prompt: string;
  answer: string;
  points: string[];
};

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_INTERVAL_DAYS = 3;
const MAX_INTERVAL_DAYS = 90;
export const DECK_SIZE = 4;

const PART_LABEL: Record<SearchPart["kind"], string> = {
  lesson: "فصل",
  topic: "موضوع",
  subtopic: "جزء",
};

type Item = { label: string; prompt: string; answer: string; points: string[] };

/**
 * Everything in an entry worth being asked about: its terms first, then its
 * chapters. An entry with neither is asked about its own takeaway line.
 */
function itemsFor(entry: Entry, parts: SearchPart[]): Item[] {
  const items: Item[] = [];

  for (const term of entry.terms) {
    if (!term.term || !term.meaning) continue;
    items.push({ label: "مصطلح", prompt: term.term, answer: term.meaning, points: [] });
  }

  for (const part of parts) {
    if (!part.title) continue;
    if (!part.body && part.points.length === 0) continue;
    items.push({ label: PART_LABEL[part.kind], prompt: part.title, answer: part.body, points: part.points });
  }

  if (items.length === 0) {
    items.push({ label: "مدخلة", prompt: entry.title, answer: entry.takeaway, points: entry.points });
  }

  return items;
}

function dueAt(entry: Entry, state: ReviewState | undefined): number {
  if (state) return Date.parse(state.dueAt) || 0;
  // Never reviewed: it enters the queue at the moment it was published, so the
  // oldest things he has never been asked about come first.
  return Date.parse(entry.publishedAt) || 0;
}

/** The four cards due soonest. Marking one pushes it back, so it leaves the deck. */
export function buildDeck(
  entries: Entry[],
  parts: PartsByEntry,
  store: ReviewStore,
  size = DECK_SIZE,
): ReviewCard[] {
  return [...entries]
    .sort(
      (a, b) =>
        dueAt(a, store[a.slug]) - dueAt(b, store[b.slug]) ||
        Date.parse(a.publishedAt) - Date.parse(b.publishedAt),
    )
    .slice(0, size)
    .map((entry): ReviewCard | null => {
      const state = store[entry.slug];
      const items = itemsFor(entry, parts.get(entry.id) ?? []);
      const item = items[(state?.reviews ?? 0) % items.length] ?? items[0];
      if (!item) return null;
      return { slug: entry.slug, title: entry.title, ...item };
    })
    .filter((card): card is ReviewCard => card !== null);
}

export function mark(
  state: ReviewState | undefined,
  result: ReviewResult,
  now = new Date(),
): ReviewState {
  const previous = state?.intervalDays ?? FIRST_INTERVAL_DAYS;
  const intervalDays =
    result === "forgotten"
      ? 1
      : Math.min(MAX_INTERVAL_DAYS, Math.max(FIRST_INTERVAL_DAYS, Math.round(previous * 2)));

  return {
    reviews: (state?.reviews ?? 0) + 1,
    intervalDays,
    lastReviewedAt: now.toISOString(),
    dueAt: new Date(now.getTime() + intervalDays * DAY_MS).toISOString(),
  };
}

export function parseStore(value: string | null | undefined): ReviewStore {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    if (typeof parsed !== "object" || parsed === null) return {};
    const store: ReviewStore = {};
    for (const [slug, raw] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof raw !== "object" || raw === null) continue;
      const record = raw as Record<string, unknown>;
      const due = typeof record.dueAt === "string" ? record.dueAt : "";
      if (!due) continue;
      store[slug] = {
        reviews: Number(record.reviews) || 0,
        intervalDays: Number(record.intervalDays) || FIRST_INTERVAL_DAYS,
        lastReviewedAt: typeof record.lastReviewedAt === "string" ? record.lastReviewedAt : due,
        dueAt: due,
      };
    }
    return store;
  } catch {
    return {};
  }
}

export function reviewedToday(store: ReviewStore, now = new Date()): number {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return Object.values(store).filter((state) => Date.parse(state.lastReviewedAt) >= start.getTime()).length;
}
