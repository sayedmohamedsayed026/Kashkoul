import { createClient } from "@supabase/supabase-js";

import { envValue } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Temporary: deletes entries by slug. Caller must hold a service key. */
export async function POST(request: Request): Promise<Response> {
  const url = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    return Response.json({ error: "setup" }, { status: 503 });
  }
  const header = request.headers.get("authorization") ?? "";
  const presented = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!presented) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const listed = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=1`, {
    headers: { apikey: presented, Authorization: `Bearer ${presented}` },
    cache: "no-store",
  });
  if (!listed.ok) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  let slugs: string[] = [];
  try {
    const body = (await request.json()) as { slugs?: unknown };
    if (Array.isArray(body.slugs)) {
      slugs = body.slugs.filter((item): item is string => typeof item === "string");
    }
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }
  if (slugs.length === 0) {
    return Response.json({ error: "missing-slugs" }, { status: 400 });
  }
  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.from("entries").delete().in("slug", slugs).select("slug");
  if (error) {
    return Response.json({ error: "delete-failed", detail: error.message }, { status: 502 });
  }
  return Response.json({ deleted: data ?? [] });
}
