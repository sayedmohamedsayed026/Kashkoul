import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/lib/supabase";
import { viewerFromRequest } from "@/lib/tracker-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The owner's door to the notebook.
 *
 * Reading is public only for published entries, and nothing at all is writable
 * with the anon key — by design, from the first migration. So this route is the
 * one place drafts can be seen and changed: it proves who is asking with their
 * own session, then writes with the service role.
 */

const COLUMNS =
  "id, slug, title, summary, points, terms, tags, takeaway, status, published_at, created_at, updated_at";

const LIMITS = { title: 300, text: 8000, tags: 12, tag: 40, points: 40, point: 500 };

type Row = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  points: string[];
  terms: { term: string; meaning: string }[];
  tags: string[];
  takeaway: string;
  status: "draft" | "published";
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

type Access = { db: SupabaseClient; email: string | null } | { error: Response };

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function strings(value: unknown, limit: number, each: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, each))
    .filter(Boolean)
    .slice(0, limit);
}

async function access(request: Request): Promise<Access> {
  const auth = await viewerFromRequest(request);
  if (!auth) return { error: Response.json({ error: "unauthorized" }, { status: 401 }) };

  const db = supabaseAdmin();
  if (!db) {
    return {
      error: Response.json(
        { error: "setup", message: "التعديل محتاج SUPABASE_SERVICE_ROLE_KEY على السيرفر." },
        { status: 503 },
      ),
    };
  }

  // The tracker remembers the one address this notebook belongs to. When it is
  // recorded, that address is the only one that gets past here.
  const { data, error } = await db.from("tracker_config").select("owner_email").maybeSingle();
  if (!error && data) {
    const owner = String((data as { owner_email?: string }).owner_email ?? "").toLowerCase();
    const email = (auth.viewer.email ?? "").toLowerCase();
    if (owner && email !== owner) {
      return { error: Response.json({ error: "forbidden" }, { status: 403 }) };
    }
  }

  return { db, email: auth.viewer.email };
}

async function jsonBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

/** Every entry, drafts first, with how many parts each one has. */
export async function GET(request: Request): Promise<Response> {
  const gate = await access(request);
  if ("error" in gate) return gate.error;

  const { data, error } = await gate.db
    .from("entries")
    .select(COLUMNS)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("owner entries: list failed", error.message);
    return Response.json({ error: "list-failed" }, { status: 502 });
  }

  const counts = new Map<string, number>();
  const { data: nodes } = await gate.db.from("entry_nodes").select("entry_id");
  for (const node of (nodes ?? []) as { entry_id: string }[]) {
    counts.set(node.entry_id, (counts.get(node.entry_id) ?? 0) + 1);
  }

  const rows = ((data ?? []) as Row[]).map((row) => ({ ...row, parts: counts.get(row.id) ?? 0 }));
  return Response.json({
    drafts: rows.filter((row) => row.status === "draft"),
    published: rows.filter((row) => row.status === "published"),
  });
}

/** Edit the entry's own fields, or publish a draft. */
export async function PATCH(request: Request): Promise<Response> {
  const gate = await access(request);
  if ("error" in gate) return gate.error;

  const body = await jsonBody<Record<string, unknown>>(request);
  if (!body) return Response.json({ error: "bad-json" }, { status: 400 });

  const slug = text(body.slug, 200);
  if (!slug) return Response.json({ error: "missing-slug" }, { status: 400 });

  const patch: Record<string, unknown> = {};

  if (body.title !== undefined) {
    const title = text(body.title, LIMITS.title);
    if (!title) return Response.json({ error: "missing-title" }, { status: 400 });
    patch.title = title;
  }
  if (body.summary !== undefined) {
    const summary = text(body.summary, LIMITS.text);
    if (!summary) return Response.json({ error: "missing-summary" }, { status: 400 });
    patch.summary = summary;
  }
  if (body.takeaway !== undefined) {
    const takeaway = text(body.takeaway, LIMITS.text);
    if (!takeaway) return Response.json({ error: "missing-takeaway" }, { status: 400 });
    patch.takeaway = takeaway;
  }
  if (body.tags !== undefined) patch.tags = strings(body.tags, LIMITS.tags, LIMITS.tag);
  if (body.points !== undefined) patch.points = strings(body.points, LIMITS.points, LIMITS.point);

  if (body.status !== undefined) {
    if (body.status !== "published" && body.status !== "draft") {
      return Response.json({ error: "bad-status" }, { status: 400 });
    }
    patch.status = body.status;
  }

  if (Object.keys(patch).length === 0) {
    return Response.json({ error: "nothing-to-change" }, { status: 400 });
  }

  const { data, error } = await gate.db
    .from("entries")
    .update(patch)
    .eq("slug", slug)
    .select(COLUMNS);

  if (error) {
    console.error("owner entries: update failed", error.message);
    return Response.json({ error: "update-failed", detail: error.message }, { status: 502 });
  }

  const row = (data ?? [])[0] as Row | undefined;
  if (!row) return Response.json({ error: "not-found" }, { status: 404 });

  const { count } = await gate.db
    .from("entry_nodes")
    .select("id", { count: "exact", head: true })
    .eq("entry_id", row.id);

  return Response.json({ entry: { ...row, parts: count ?? 0 } });
}

/** Delete an entry and, with it, every chapter under it. */
export async function DELETE(request: Request): Promise<Response> {
  const gate = await access(request);
  if ("error" in gate) return gate.error;

  const body = await jsonBody<{ slug?: unknown }>(request);
  if (!body) return Response.json({ error: "bad-json" }, { status: 400 });

  const slug = text(body.slug, 200);
  if (!slug) return Response.json({ error: "missing-slug" }, { status: 400 });

  const { data, error } = await gate.db.from("entries").delete().eq("slug", slug).select("slug");
  if (error) {
    console.error("owner entries: delete failed", error.message);
    return Response.json({ error: "delete-failed", detail: error.message }, { status: 502 });
  }
  if ((data ?? []).length === 0) return Response.json({ error: "not-found" }, { status: 404 });

  return Response.json({ deleted: true, slug });
}
