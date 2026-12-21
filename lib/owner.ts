import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "./supabase";
import { viewerFromRequest } from "./tracker-auth";

export type OwnerAccess = { db: SupabaseClient; email: string | null } | { error: Response };

/**
 * Who is asking, and may they write.
 *
 * The public key can read published entries and nothing else, so every write
 * goes through the service role — which means every route that writes has to
 * prove the caller is the one account this notebook belongs to first.
 */
export async function ownerAccess(request: Request): Promise<OwnerAccess> {
  const auth = await viewerFromRequest(request);
  if (!auth) return { error: Response.json({ error: "unauthorized" }, { status: 401 }) };

  const db = supabaseAdmin();
  if (!db) {
    return {
      error: Response.json(
        { error: "setup", message: "الكتابة محتاجة SUPABASE_SERVICE_ROLE_KEY على السيرفر." },
        { status: 503 },
      ),
    };
  }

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
