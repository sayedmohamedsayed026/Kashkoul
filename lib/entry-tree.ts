/**
 * The shape of an entry that is divided into parts.
 *
 * An entry holds ordered lessons, a lesson holds ordered topics, a topic holds
 * ordered subtopics. Everything lives in one table (`entry_nodes`), so the page
 * reads one flat list and this file puts the tree back together.
 *
 * An entry with no parts is not a special case anywhere else in the app: it
 * simply has an empty outline, and the entry page renders it as one flat note
 * exactly as it did before this existed.
 */

export const NODE_KINDS = ["lesson", "topic", "subtopic"] as const;
export type NodeKind = (typeof NODE_KINDS)[number];

/** One row of public.entry_nodes, exactly as Postgres returns it. */
export type NodeRow = {
  id: string;
  entry_id: string;
  parent_id: string | null;
  kind: NodeKind;
  position: number;
  slug: string;
  title: string;
  body: string;
  points: string[];
  code: string | null;
};

/** Anything that carries study material, at any depth. */
export type Block = {
  id: string;
  slug: string;
  title: string;
  body: string;
  points: string[];
  code: string | null;
};

export type Topic = Block & { subtopics: Block[] };
export type Lesson = Block & { topics: Topic[] };

export type Outline = {
  lessons: Lesson[];
  /** How many parts in total, for "الدرس 2 من 12" and for the summary line. */
  lessonCount: number;
  topicCount: number;
  subtopicCount: number;
};

export const EMPTY_OUTLINE: Outline = {
  lessons: [],
  lessonCount: 0,
  topicCount: 0,
  subtopicCount: 0,
};

export const NODE_COLUMNS =
  "id, entry_id, parent_id, kind, position, slug, title, body, points, code";

/** Postgres and PostgREST both have a way of saying "that table is not there". */
export function isMissingTable(error: { code?: string; message?: string }): boolean {
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    (error.message ?? "").includes("Could not find the table")
  );
}

function toBlock(row: NodeRow): Block {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    body: row.body ?? "",
    points: Array.isArray(row.points) ? row.points : [],
    code: row.code,
  };
}

function byPosition(a: NodeRow, b: NodeRow): number {
  return a.position - b.position || a.title.localeCompare(b.title);
}

/**
 * Rows in, tree out. Rows whose parent is missing are dropped rather than
 * rendered in the wrong place: the guard trigger makes that impossible, so a
 * gap here would mean something stranger than a rendering bug.
 */
export function buildOutline(rows: NodeRow[]): Outline {
  const lessons: Lesson[] = [];
  const lessonById = new Map<string, Lesson>();
  const topicById = new Map<string, Topic>();

  for (const row of rows.filter((r) => r.kind === "lesson").sort(byPosition)) {
    const lesson: Lesson = { ...toBlock(row), topics: [] };
    lessons.push(lesson);
    lessonById.set(row.id, lesson);
  }

  for (const row of rows.filter((r) => r.kind === "topic").sort(byPosition)) {
    const parent = row.parent_id ? lessonById.get(row.parent_id) : undefined;
    if (!parent) continue;
    const topic: Topic = { ...toBlock(row), subtopics: [] };
    parent.topics.push(topic);
    topicById.set(row.id, topic);
  }

  let subtopicCount = 0;
  for (const row of rows.filter((r) => r.kind === "subtopic").sort(byPosition)) {
    const parent = row.parent_id ? topicById.get(row.parent_id) : undefined;
    if (!parent) continue;
    parent.subtopics.push(toBlock(row));
    subtopicCount += 1;
  }

  const topicCount = rows.filter((r) => r.kind === "topic").length;

  return { lessons, lessonCount: lessons.length, topicCount, subtopicCount };
}

/**
 * A heading turned into something that works after a `#` in a URL.
 *
 * Arabic is kept as it is: browsers and the anchor both handle it, and a
 * transliterated slug would be a second name for the same heading. Anything
 * that is not a letter or a digit becomes a single dash.
 */
export function slugify(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "part";
}

/** Two headings can share a title; their anchors cannot share a slug. */
export function uniqueSlug(base: string, used: Set<string>): string {
  const start = slugify(base);
  if (!used.has(start)) {
    used.add(start);
    return start;
  }
  let n = 2;
  while (used.has(`${start}-${n}`)) n += 1;
  const next = `${start}-${n}`;
  used.add(next);
  return next;
}
