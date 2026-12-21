import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { assertServerEnv, envValue } from "./env";

let client: SupabaseClient | null = null;

/**
 * Read-only client for the public site: the anon key plus RLS, which only
 * ever exposes rows where status = 'published'.
 *
 * Every request skips the cache, so an entry inserted from outside the app
 * shows up on the next page load instead of waiting for a redeploy.
 */
export function supabaseReader(): SupabaseClient | null {
  // A missing URL or key is a setup mistake, not an empty site: fail here with
  // the fix in the message instead of rendering pages with no entries.
  assertServerEnv();
  const url = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const anonKey = envValue("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !anonKey) return null;

  client ??= createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
  });
  return client;
}

export function hasSupabase(): boolean {
  return Boolean(envValue("NEXT_PUBLIC_SUPABASE_URL") && envValue("NEXT_PUBLIC_SUPABASE_ANON_KEY"));
}

/**
 * The writer. The service role bypasses row level security, so this client is
 * only ever built inside a route that has already proven the caller is the
 * owner — never on a page a reader can reach.
 */
export function supabaseAdmin(): SupabaseClient | null {
  const url = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const key = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
