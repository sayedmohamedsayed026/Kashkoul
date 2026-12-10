import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { envValue } from "@/lib/env";

export type Viewer = { id: string; email: string | null };

export type ViewerSession = { viewer: Viewer; db: SupabaseClient };

/**
 * The tracker never trusts a request on its own: it asks Supabase Auth who the
 * bearer token belongs to, then hands back a client that carries that token, so
 * every query still runs under row level security as that user.
 */
export async function viewerFromRequest(request: Request): Promise<ViewerSession | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;

  const url = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const anonKey = envValue("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !anonKey) return null;

  const check = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!check.ok) return null;

  const user = (await check.json()) as { id?: string; email?: string };
  if (!user.id) return null;

  const db = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  return { viewer: { id: user.id, email: user.email ?? null }, db };
}
