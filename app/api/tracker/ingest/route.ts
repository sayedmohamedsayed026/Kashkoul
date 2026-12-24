import { createClient } from "@supabase/supabase-js";

import { envValue } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The one way a row gets into the tracker from outside.
 *
 * Whoever prepares an application (an agent, a script, a future importer) calls
 * this with the service key. The browser never can: the key is server-only, and
 * the check below is the only door. The page itself is read-only towards this
 * route.
 *
 * POST /api/tracker/ingest
 *   Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY
 *   {
 *     "company": "3C Online Coding School",   required
 *     "role": "Web Development instructor",
 *     "date": "2026-12-10",                   the day it was drafted or sent
 *     "status": "draft" | "sent" | "replied", default "sent"
 *     "sent_to": "hr@company.com",            the address it was sent to
 *     "link": "https://...",                  the posting, shown as المصدر
 *     "field": "what the company works in",
 *     "stack": ["Node.js", "React"],
 *     "notes": "free text",
 *     "company_domain": "3cschool.net"
 *   }
 *
 * The same company and role updates the existing row instead of adding a second
 * one, so a draft that later gets sent is one row that moves from "مسودة" to
 * "مستني" rather than two rows.
 */

type Status = "draft" | "sent" | "replied";

type Body = {
  company?: string;
  role?: string | null;
  date?: string | null;
  sent_to?: string | null;
  status?: Status;
  link?: string | null;
  field?: string | null;
  stack?: string[] | null;
  notes?: string | null;
  company_domain?: string | null;
};

function bearer(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

/** A missing grant is a setup mistake with one fix, so say which one. */
function failure(error: { code?: string; message: string }, kind: string): Response {
  if (error.code === "42501") {
    return Response.json(
      {
        error: "grant-missing",
        message:
          "service_role has no privileges on public.applications. Run supabase/migrations/0002_applications.sql again: the grants are at the end of the file.",
      },
      { status: 503 },
    );
  }
  return Response.json({ error: kind, detail: error.message }, { status: 502 });
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * The address a caller says the mail went to, or undefined when it does not say.
 *
 * undefined and null are different answers: undefined leaves whatever the row
 * already holds alone (an older caller that never heard of the field must not
 * erase it), null clears it, and a value that is not an address is refused
 * rather than stored as something the search would then never find.
 */
function readSentTo(value: unknown): { ok: true; value: string | null | undefined } | { ok: false } {
  if (value === undefined) return { ok: true, value: undefined };
  if (value === null) return { ok: true, value: null };
  const address = String(value).trim().toLowerCase();
  if (!address) return { ok: true, value: null };
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)
    ? { ok: true, value: address }
    : { ok: false };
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
  // A valid service key for this project, whichever of them the caller holds:
  // only the service role can list auth users, so a successful call is proof.
  const presented = bearer(request);
  if (!presented) return Response.json({ error: "unauthorized" }, { status: 401 });

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }

  const company = (body.company ?? "").trim();
  if (company.length < 2) {
    return Response.json({ error: "missing-company" }, { status: 400 });
  }
  const role = (body.role ?? "").trim() || null;
  const status: Status =
    body.status === "draft" || body.status === "replied" ? body.status : "sent";
  const date = isDate(body.date) ? body.date : new Date().toISOString().slice(0, 10);
  const stack = Array.isArray(body.stack) ? body.stack.filter((item) => typeof item === "string") : [];
  const sentTo = readSentTo(body.sent_to);
  if (!sentTo.ok) {
    return Response.json({ error: "bad-sent-to", message: "sent_to must be an email address." }, { status: 400 });
  }

  // The tracker has exactly one owner; the service key writes for that account.
  const listed = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=2`, {
    headers: { apikey: presented, Authorization: `Bearer ${presented}` },
    cache: "no-store",
  });
  if (!listed.ok) {
    console.error("ingest: caller is not a service key", listed.status);
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const users = (await listed.json()) as { users?: { id?: string }[] };
  const owner = users.users?.[0]?.id;
  if (!owner || (users.users?.length ?? 0) > 1) {
    return Response.json({ error: "owner-unclear" }, { status: 409 });
  }

  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const row = {
    user_id: owner,
    company,
    company_domain: (body.company_domain ?? "").trim() || null,
    role,
    applied_at: date,
    channel: status === "draft" ? "draft" : "email",
    ...(sentTo.value === undefined ? {} : { sent_to: sentTo.value }),
    replied: status === "replied",
    field: (body.field ?? "").trim() || null,
    field_inferred: Boolean((body.field ?? "").trim()),
    stack,
    stack_inferred: stack.length > 0,
    stack_source: (body.link ?? "").trim() || null,
    notes: (body.notes ?? "").trim() || null,
    updated_at: new Date().toISOString(),
  };

  let existing = db.from("applications").select("id").eq("user_id", owner).ilike("company", company);
  existing = role ? existing.ilike("role", role) : existing.is("role", null);
  const found = await existing.maybeSingle();

  if (found.error) {
    console.error("ingest: lookup failed", found.error.message);
    return failure(found.error, "lookup-failed");
  }

  if (found.data) {
    const { error } = await db
      .from("applications")
      .update(row)
      .eq("id", (found.data as { id: string }).id);
    if (error) {
      console.error("ingest: update failed", error.message);
      return failure(error, "update-failed");
    }
    return Response.json({ action: "updated", company, role, status });
  }

  const { data, error } = await db.from("applications").insert(row).select("id");
  if (error) {
    console.error("ingest: insert failed", error.message);
    return failure(error, "insert-failed");
  }
  return Response.json({
    action: "created",
    id: (data ?? [])[0]?.id ?? null,
    company,
    role,
    status,
  });
}
