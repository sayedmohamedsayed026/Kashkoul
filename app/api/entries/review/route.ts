import type { SupabaseClient } from "@supabase/supabase-js";

import { listPartsByEntry, listPublished } from "@/lib/entries";
import { ownerAccess } from "@/lib/owner";
import { buildDeck, mark, parseStore, reviewedToday, type ReviewResult, type ReviewStore } from "@/lib/review";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The review state lives in the project's existing server-side key/value table
 * (`push_config`), under one key, as JSON. It is a handful of dates, not a
 * relation: no migration to run by hand, and the public key cannot read it.
 */
const KEY = "entry_reviews";

async function readStore(db: SupabaseClient): Promise<ReviewStore> {
  const { data, error } = await db.from("push_config").select("value").eq("key", KEY).maybeSingle();
  if (error) {
    console.error("review: reading state failed", error.message);
    return {};
  }
  return parseStore((data as { value?: string | null } | null)?.value ?? null);
}

async function writeStore(db: SupabaseClient, store: ReviewStore): Promise<boolean> {
  const { error } = await db
    .from("push_config")
    .upsert({ key: KEY, value: JSON.stringify(store), updated_at: new Date().toISOString() });
  if (error) {
    console.error("review: saving state failed", error.message);
    return false;
  }
  return true;
}

/** Today's cards. */
export async function GET(request: Request): Promise<Response> {
  const gate = await ownerAccess(request);
  if ("error" in gate) return gate.error;

  const entries = await listPublished(500);
  const [parts, store] = await Promise.all([
    listPartsByEntry(entries.map((entry) => entry.id)),
    readStore(gate.db),
  ]);

  return Response.json({
    deck: buildDeck(entries, parts, store),
    reviewed: reviewedToday(store),
    total: entries.length,
  });
}

/** One card answered: "فاكره" or "نسيته". */
export async function POST(request: Request): Promise<Response> {
  const gate = await ownerAccess(request);
  if ("error" in gate) return gate.error;

  let body: { slug?: unknown; result?: unknown };
  try {
    body = (await request.json()) as { slug?: unknown; result?: unknown };
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }

  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  const result: ReviewResult | null =
    body.result === "known" || body.result === "forgotten" ? body.result : null;
  if (!slug || !result) return Response.json({ error: "bad-request" }, { status: 400 });

  const store = await readStore(gate.db);
  const next = mark(store[slug], result);
  store[slug] = next;

  if (!(await writeStore(gate.db, store))) {
    return Response.json({ error: "save-failed" }, { status: 502 });
  }

  return Response.json({ ok: true, slug, state: next, reviewed: reviewedToday(store) });
}
