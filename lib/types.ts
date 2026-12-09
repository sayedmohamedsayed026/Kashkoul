export const SOURCE_TYPES = ["video", "course", "article", "book", "other"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export type Status = "draft" | "published";

export type Term = {
  term: string;
  meaning: string;
};

/** One row of public.entries, exactly as Postgres returns it. */
export type EntryRow = {
  id: string;
  slug: string;
  title: string;
  source_url: string | null;
  source_type: SourceType;
  summary: string;
  points: string[];
  terms: Term[];
  code: string | null;
  tags: string[];
  takeaway: string;
  status: Status;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

/** What the pages render: camelCase, published date resolved. */
export type Entry = {
  id: string;
  slug: string;
  title: string;
  sourceUrl: string | null;
  sourceType: SourceType;
  summary: string;
  points: string[];
  terms: Term[];
  code: string | null;
  tags: string[];
  takeaway: string;
  publishedAt: string;
  updatedAt: string;
};

export const SOURCE_LABELS: Record<SourceType, string> = {
  video: "فيديو",
  course: "كورس",
  article: "مقال",
  book: "كتاب",
  other: "حاجة تانية",
};
