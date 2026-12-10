import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { envValue } from "@/lib/env";
import { slugify, uniqueSlug, type NodeKind } from "@/lib/entry-tree";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The one way an entry gets in from outside.
 *
 * Same door as the tracker's ingest: the service key, checked on the server,
 * never the browser. The public key cannot reach this route at all.
 *
 * POST /api/entries/ingest
 *   Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY
 *   {
 *     "slug": "github-actions",        required, latin, becomes /n/<slug>
 *     "title": "...",                  required
 *     "summary": "...",                required
 *     "takeaway": "...",               required
 *     "status": "published" | "draft", default "published"
 *     "source_url": "https://...",
 *     "source_type": "video" | "course" | "article" | "book" | "other",
 *     "tags": ["CI/CD"],
 *     "points": ["one idea per string"],
 *     "terms": [{"term": "...", "meaning": "..."}],
 *     "code": "optional code block",
 *     "lessons": [
 *       { "title": "الدرس الأول", "body": "...", "points": ["..."], "code": null,
 *         "topics": [
 *           { "title": "موضوع", "body": "...",
 *             "subtopics": [{ "title": "فرعي", "body": "..." }] }
 *         ] }
 *     ]
 *   }
 *
 * The same slug updates the entry instead of adding a second one, and its
 * lessons are replaced as a set: send the whole structure every time, which is
 * what a summary written in one go already is.
 *
 * Without `lessons` this is exactly the old behaviour: one flat entry, and it
 * works whether or not 0003 has been run yet.
 */

type InNode = {
  title?: string;
  slug?: string;
  body?: string;
  points?: unknown;
  code?: string | null;
};

type InTopic = InNode & { subtopics?: InNode[] };
type InLesson = InNode & { topics?: InTopic[] };

type Body = {
  slug?: string;
  title?: string;
  summary?: string;
  takeaway?: string;
  status?: string;
  source_url?: string | null;
  source_type?: string;
  tags?: unknown;
  points?: unknown;
  terms?: unknown;
  code?: string | null;
  lessons?: InLesson[];
};

const LIMITS = { lessons: 80, topics: 60, subtopics: 60, title: 300, body: 40000, code: 20000 };
const SOURCE_TYPES = new Set(["video", "course", "article", "book", "other"]);

function bearer(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

function terms(value: unknown): { term: string; meaning: string }[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is { term: string; meaning: string } =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as { term?: unknown }).term === "string" &&
        typeof (item as { meaning?: unknown }).meaning === "string",
    )
    .map((item) => ({ term: item.term.trim(), meaning: item.meaning.trim() }))
    .filter((item) => item.term.length > 0);
}

/** A missing table or a missing grant is a setup mistake with one fix. */
function setupFailure(error: { code?: string; message: string }): Response | null {
  if (error.code === "42P01" || error.code === "PGRST205" || error.message.includes("Could not find the table")) {
    return Response.json(
      {
        error: "migration-missing",
        message:
          "public.entry_nodes does not exist yet. Run supabase/migrations/0003_entry_lessons.sql in the Supabase SQL Editor, then send this again.",
      },
      { status: 503 },
    );
  }
  if (error.code === "42501") {
    return Response.json(
      {
        error: "grant-missing",
        message:
          "service_role has no privileges on this table. Run supabase/migrations/0003_entry_lessons.sql: the grants are at the end of the file.",
      },
      { status: 503 },
    );
  }
  return null;
}

type NodeInsert = {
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

function nodeRow(
  entryId: string,
  parentId: string | null,
  kind: NodeKind,
  position: number,
  node: InNode,
  used: Set<string>,
): NodeInsert {
  const title = text(node.title, LIMITS.title) || `${kind} ${position + 1}`;
  return {
    entry_id: entryId,
    parent_id: parentId,
    kind,
    position,
    slug: uniqueSlug(node.slug ? slugify(text(node.slug, 60)) : title, used),
    title,
    body: text(node.body, LIMITS.body),
    points: strings(node.points),
    code: node.code ? text(node.code, LIMITS.code) : null,
  };
}

export async function POST(request: Request): Promise<Response> {
  const url = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    return Response.json(
      { error: "setup", message: "SUPABASE_SERVICE_ROLE_KEY is not set on the server." },
      { status: 503 },
    );
  }

  const presented = bearer(request);
  if (!presented) return Response.json({ error: "unauthorized" }, { status: 401 });

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }

  const slug = slugify(text(body.slug, 120));
  const title = text(body.title, LIMITS.title);
  const summary = text(body.summary, LIMITS.body);
  const takeaway = text(body.takeaway, LIMITS.body);
  if (!slug || !title || !summary || !takeaway) {
    return Response.json(
      { error: "missing-fields", message: "slug, title, summary and takeaway are required." },
      { status: 400 },
    );
  }

  // Only the service role can list auth users, so a call that succeeds here is
  // proof the caller holds a service key for this project. No owner is needed:
  // entries belong to the site, not to an account.
  const listed = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=1`, {
    headers: { apikey: presented, Authorization: `Bearer ${presented}` },
    cache: "no-store",
  });
  if (!listed.ok) {
    console.error("entries ingest: caller is not a service key", listed.status);
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const sourceType = SOURCE_TYPES.has(body.source_type ?? "") ? (body.source_type as string) : "other";
  const status = body.status === "draft" ? "draft" : "published";
  const row = {
    slug,
    title,
    summary,
    takeaway,
    status,
    source_url: text(body.source_url, 500) || null,
    source_type: sourceType,
    tags: strings(body.tags),
    points: strings(body.points),
    terms: terms(body.terms),
    code: body.code ? text(body.code, LIMITS.code) : null,
  };

  const existing = await db.from("entries").select("id").eq("slug", slug).maybeSingle();
  if (existing.error) {
    const setup = setupFailure(existing.error);
    if (setup) return setup;
    console.error("entries ingest: lookup failed", existing.error.message);
    return Response.json({ error: "lookup-failed", detail: existing.error.message }, { status: 502 });
  }

  let entryId: string;
  let action: "created" | "updated";

  if (existing.data) {
    entryId = (existing.data as { id: string }).id;
    action = "updated";
    const { error } = await db.from("entries").update(row).eq("id", entryId);
    if (error) {
      console.error("entries ingest: update failed", error.message);
      return Response.json({ error: "update-failed", detail: error.message }, { status: 502 });
    }
  } else {
    action = "created";
    const { data, error } = await db.from("entries").insert(row).select("id").single();
    if (error) {
      console.error("entries ingest: insert failed", error.message);
      return Response.json({ error: "insert-failed", detail: error.message }, { status: 502 });
    }
    entryId = (data as { id: string }).id;
  }

  const lessons = Array.isArray(body.lessons) ? body.lessons.slice(0, LIMITS.lessons) : [];
  let counts = { lessons: 0, topics: 0, subtopics: 0 };

  if (lessons.length > 0) {
    const cleared = await db.from("entry_nodes").delete().eq("entry_id", entryId);
    if (cleared.error) {
      const setup = setupFailure(cleared.error);
      if (setup) return setup;
      console.error("entries ingest: clearing parts failed", cleared.error.message);
      return Response.json({ error: "nodes-clear-failed", detail: cleared.error.message }, { status: 502 });
    }

    // One slug space for the whole entry, so every anchor on the page is unique.
    const used = new Set<string>();

    const lessonRows: NodeInsert[] = [];
    lessons.forEach((lesson, i) => {
      lessonRows.push(nodeRow(entryId, null, "lesson", i, lesson, used));
    });

    const lessonIds = await insertNodes(db, lessonRows);
    if (lessonIds instanceof Response) return lessonIds;

    const topicRows: NodeInsert[] = [];
    const topicSources: InTopic[] = [];
    for (let i = 0; i < lessons.length; i += 1) {
      const lesson = lessons[i];
      const lessonId = lessonIds[i];
      if (!lesson || !lessonId) {
        return Response.json({ error: "nodes-insert-failed" }, { status: 502 });
      }
      const topics = Array.isArray(lesson.topics) ? lesson.topics.slice(0, LIMITS.topics) : [];
      topics.forEach((topic, j) => {
        topicRows.push(nodeRow(entryId, lessonId, "topic", j, topic, used));
        topicSources.push(topic);
      });
    }

    const topicIds = await insertNodes(db, topicRows);
    if (topicIds instanceof Response) return topicIds;

    const subRows: NodeInsert[] = [];
    for (let t = 0; t < topicRows.length; t += 1) {
      const topicId = topicIds[t];
      const source = topicSources[t];
      if (!topicId || !source) {
        return Response.json({ error: "nodes-insert-failed" }, { status: 502 });
      }
      const subs = Array.isArray(source.subtopics) ? source.subtopics.slice(0, LIMITS.subtopics) : [];
      subs.forEach((sub, k) => {
        subRows.push(nodeRow(entryId, topicId, "subtopic", k, sub, used));
      });
    }

    const subIds = await insertNodes(db, subRows);
    if (subIds instanceof Response) return subIds;

    counts = { lessons: lessonRows.length, topics: topicRows.length, subtopics: subRows.length };
  }

  const site = envValue("NEXT_PUBLIC_SITE_URL") ?? "https://kashkouly.vercel.app";

  return Response.json({
    action,
    id: entryId,
    slug,
    status,
    url: `${site}/n/${encodeURIComponent(slug)}`,
    ...counts,
  });
}

/** Insert one level and hand back the new ids in the order they went in. */
async function insertNodes(db: SupabaseClient, rows: NodeInsert[]): Promise<string[] | Response> {
  if (rows.length === 0) return [];
  const { data, error } = await db.from("entry_nodes").insert(rows).select("id, slug");
  if (error) {
    const setup = setupFailure(error);
    if (setup) return setup;
    console.error("entries ingest: inserting parts failed", error.message);
    return Response.json({ error: "nodes-insert-failed", detail: error.message }, { status: 502 });
  }
  const bySlug = new Map((data as { id: string; slug: string }[]).map((item) => [item.slug, item.id]));
  return rows.map((item) => bySlug.get(item.slug) ?? "");
}
