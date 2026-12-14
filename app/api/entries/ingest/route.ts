import { createClient } from "@supabase/supabase-js";

import { envValue } from "@/lib/env";
import { writeEntry, type EntryInput } from "@/lib/entries-write";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The one way an entry gets in from outside the app.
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
 *             "subtopics": [{ "title": "فرعي", "body": "..." }] } ] }
 *     ]
 *   }
 *
 * The same slug updates the entry instead of adding a second one, and its
 * lessons are replaced as a set: send the whole structure every time, which is
 * what a summary written in one go already is.
 *
 * Without `lessons` this is exactly the old behaviour: one flat entry, and it
 * works whether or not 0003 has been run yet.
 *
 * The write itself lives in lib/entries-write.ts, because the video page writes
 * entries too and both have to produce the same shape.
 */

function bearer(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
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

  let body: EntryInput;
  try {
    body = (await request.json()) as EntryInput;
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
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

  const written = await writeEntry(db, body);
  if (written instanceof Response) return written;

  const site = envValue("NEXT_PUBLIC_SITE_URL") ?? "https://kashkouly.vercel.app";

  return Response.json({
    action: written.action,
    id: written.id,
    slug: written.slug,
    status: written.status,
    url: `${site}/n/${encodeURIComponent(written.slug)}`,
    lessons: written.lessons,
    topics: written.topics,
    subtopics: written.subtopics,
  });
}
