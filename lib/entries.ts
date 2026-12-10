import seedRows from "@/content/seed-entries.json";
import {
  buildOutline,
  EMPTY_OUTLINE,
  isMissingTable,
  NODE_COLUMNS,
  type NodeRow,
  type Outline,
} from "./entry-tree";
import { supabaseReader } from "./supabase";
import type { Entry, EntryRow, Term } from "./types";

const COLUMNS =
  "id, slug, title, source_url, source_type, summary, points, terms, code, tags, takeaway, status, published_at, created_at, updated_at";

/**
 * Before the Supabase project is wired up, the site renders the same three
 * entries that supabase/seed.sql inserts. Both come from content/seed-entries.json,
 * so what you see locally is exactly what the seed puts in the database.
 */
const SEED: EntryRow[] = seedRows as EntryRow[];

function toEntry(row: EntryRow): Entry {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    sourceUrl: row.source_url,
    sourceType: row.source_type,
    summary: row.summary,
    points: Array.isArray(row.points) ? row.points : [],
    terms: Array.isArray(row.terms) ? row.terms : [],
    code: row.code,
    tags: Array.isArray(row.tags) ? row.tags : [],
    takeaway: row.takeaway,
    publishedAt: row.published_at ?? row.created_at,
    updatedAt: row.updated_at,
  };
}

function byNewest(a: Entry, b: Entry): number {
  return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
}

function seedPublished(): Entry[] {
  return SEED.filter((row) => row.status === "published").map(toEntry).sort(byNewest);
}

export async function listPublished(limit = 60): Promise<Entry[]> {
  const supabase = supabaseReader();
  if (!supabase) return seedPublished().slice(0, limit);

  const { data, error } = await supabase
    .from("entries")
    .select(COLUMNS)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(`قراءة المدخلات فشلت: ${error.message}`);
  return (data as EntryRow[]).map(toEntry);
}

export async function getEntry(slug: string): Promise<Entry | null> {
  const supabase = supabaseReader();
  if (!supabase) {
    return seedPublished().find((entry) => entry.slug === slug) ?? null;
  }

  const { data, error } = await supabase
    .from("entries")
    .select(COLUMNS)
    .eq("status", "published")
    .eq("slug", slug)
    .maybeSingle();

  if (error) throw new Error(`قراءة المدخلة فشلت: ${error.message}`);
  return data ? toEntry(data as EntryRow) : null;
}

export async function listByTag(tag: string): Promise<Entry[]> {
  const supabase = supabaseReader();
  if (!supabase) {
    return seedPublished().filter((entry) => entry.tags.includes(tag));
  }

  const { data, error } = await supabase
    .from("entries")
    .select(COLUMNS)
    .eq("status", "published")
    .contains("tags", [tag])
    .order("published_at", { ascending: false });

  if (error) throw new Error(`قراءة الوسم فشلت: ${error.message}`);
  return (data as EntryRow[]).map(toEntry);
}

export async function listTags(): Promise<{ tag: string; count: number }[]> {
  const entries = await listPublished(500);
  const counts = new Map<string, number>();
  for (const entry of entries) {
    for (const tag of entry.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/**
 * The parts of one entry: lessons, their topics, their subtopics.
 *
 * Before 0003 has been run the table is not there, and that is not a reason to
 * break every entry page: an entry with no parts is a normal entry, so a
 * missing table reads as an empty outline.
 */
export async function getOutline(entryId: string): Promise<Outline> {
  const supabase = supabaseReader();
  if (!supabase) return EMPTY_OUTLINE;

  const { data, error } = await supabase
    .from("entry_nodes")
    .select(NODE_COLUMNS)
    .eq("entry_id", entryId)
    .order("position", { ascending: true });

  if (error) {
    if (isMissingTable(error)) return EMPTY_OUTLINE;
    throw new Error(`قراءة أجزاء المدخلة فشلت: ${error.message}`);
  }

  return buildOutline((data ?? []) as NodeRow[]);
}
