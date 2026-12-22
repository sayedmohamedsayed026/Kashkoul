import seedRows from "@/content/seed-entries.json";
import { cache } from "react";
import {
  buildOutline,
  EMPTY_OUTLINE,
  isMissingTable,
  NODE_COLUMNS,
  type NodeRow,
  type Outline,
} from "./entry-tree";
import { supabaseReader } from "./supabase";
import type { PartsByEntry, SearchPart } from "./search";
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
    .order("id") // Keep page boundaries stable when published times tie.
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
 * One entry and its parts in a single round trip.
 *
 * The page needs both, and it asks for them twice: once for the metadata and
 * once for the render. Asking PostgREST for the parts embedded in the entry is
 * one request instead of three, and React's cache() makes the second ask free
 * inside the same request. This is what a title click was waiting on.
 */
export const getEntryBundle = cache(
  async (slug: string): Promise<{ entry: Entry; outline: Outline } | null> => {
    const supabase = supabaseReader();
    if (!supabase) {
      const entry = seedPublished().find((item) => item.slug === slug) ?? null;
      return entry ? { entry, outline: EMPTY_OUTLINE } : null;
    }

    const { data, error } = await supabase
      .from("entries")
      .select(`${COLUMNS}, entry_nodes(${NODE_COLUMNS})`)
      .eq("status", "published")
      .eq("slug", slug)
      .maybeSingle();

    if (error) {
      // Before 0003 has run the embed has nothing to point at; the entry itself
      // is still readable, it just has no parts.
      if (isMissingTable(error)) {
        const entry = await getEntry(slug);
        return entry ? { entry, outline: EMPTY_OUTLINE } : null;
      }
      throw new Error(`قراءة المدخلة فشلت: ${error.message}`);
    }
    if (!data) return null;

    const row = data as unknown as EntryRow & { entry_nodes?: NodeRow[] };
    return { entry: toEntry(row), outline: buildOutline(row.entry_nodes ?? []) };
  },
);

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

/**
 * The parts of many entries at once, for search.
 *
 * Search has to see inside the chapters — their titles, their bodies and their
 * bullets — and one query for every entry on the page is still one query.
 */
export async function listPartsByEntry(entryIds: string[]): Promise<PartsByEntry> {
  const map: PartsByEntry = new Map();
  if (entryIds.length === 0) return map;
  const supabase = supabaseReader();
  if (!supabase) return map;

  const { data, error } = await supabase
    .from("entry_nodes")
    .select("entry_id, kind, title, body, points")
    .in("entry_id", entryIds);

  if (error) {
    if (isMissingTable(error)) return map;
    throw new Error(`قراءة أجزاء المدخلات فشلت: ${error.message}`);
  }

  type PartRow = {
    entry_id: string;
    kind: SearchPart["kind"];
    title: string | null;
    body: string | null;
    points: string[] | null;
  };

  for (const row of (data ?? []) as PartRow[]) {
    const list = map.get(row.entry_id) ?? [];
    list.push({
      kind: row.kind,
      title: row.title ?? "",
      body: row.body ?? "",
      points: Array.isArray(row.points) ? row.points : [],
    });
    map.set(row.entry_id, list);
  }
  return map;
}
