import { viewerFromRequest } from "@/lib/tracker-auth";
import { outcomeFromParam, sentToPattern, type ApplicationOutcome, type ApplicationRow } from "@/lib/tracker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FIELDS = [
  "company",
  "company_domain",
  "role",
  "applied_at",
  "channel",
  "sent_to",
  "replied",
  "replied_at",
  "reply_kind",
  "status",
  "field",
  "field_inferred",
  "stack",
  "stack_inferred",
  "stack_source",
  "notes",
  "hidden",
] as const;

function pick(item: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of FIELDS) {
    if (item[key] !== undefined) out[key] = item[key];
  }
  return out;
}

function unauthorized(): Response {
  return Response.json({ error: "unauthorized" }, { status: 401 });
}

/**
 * Everything this user has applied to, newest first. Reading is his session
 * only; writing from outside happens in /api/tracker/ingest.
 *
 * `?to=` narrows it to the addresses that contain what he typed, and
 * `?outcome=` to one state (waiting, replied, interview, rejected, accepted,
 * draft). Both matches happen in Postgres, not in the page: the browser never
 * holds the whole list to sift through, and the answer stays right as the list
 * grows. The two compose - a search inside one tab is one query.
 */
export async function GET(request: Request): Promise<Response> {
  const auth = await viewerFromRequest(request);
  if (!auth) return unauthorized();

  const search = new URL(request.url).searchParams;
  const to = (search.get("to") ?? "").trim();
  const pattern = sentToPattern(to);
  const outcome = outcomeFromParam(search.get("outcome"));

  let query = auth.db
    .from("applications")
    .select("*")
    .eq("hidden", false)
    .order("applied_at", { ascending: false });
  if (pattern) query = query.ilike("sent_to", pattern);
  if (outcome) query = query.eq("outcome", outcome);

  const { data, error } = await query;

  if (error) {
    console.error("tracker list failed", error.message);
    return Response.json({ error: "list-failed" }, { status: 502 });
  }

  // How many there are in each tab, under the same search, so the tabs can
  // show what clicking one would give him and the count line can say "3 of 41"
  // instead of leaving him wondering what the rest of the list looks like.
  // One column, not the rows: the list itself is still the server's answer.
  let countsQuery = auth.db.from("applications").select("outcome").eq("hidden", false);
  if (pattern) countsQuery = countsQuery.ilike("sent_to", pattern);
  const counted = await countsQuery;

  let counts: Record<string, number> | null = null;
  let total: number | null = null;
  if (!counted.error) {
    counts = {};
    for (const row of (counted.data ?? []) as { outcome: ApplicationOutcome }[]) {
      counts[row.outcome] = (counts[row.outcome] ?? 0) + 1;
    }
    total = (counted.data ?? []).length;
  }

  return Response.json({
    applications: (data ?? []) as ApplicationRow[],
    to: to || null,
    outcome,
    total,
    counts,
  });
}

/** His corrections. A field or stack he writes stops being marked as inferred. */
export async function PATCH(request: Request): Promise<Response> {
  const auth = await viewerFromRequest(request);
  if (!auth) return unauthorized();

  let body: { id?: string } & Record<string, unknown>;
  try {
    body = (await request.json()) as { id?: string } & Record<string, unknown>;
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return Response.json({ error: "missing-id" }, { status: 400 });

  const row = pick(body);
  if (typeof row.field === "string") row.field_inferred = false;
  if (Array.isArray(row.stack)) row.stack_inferred = false;
  row.updated_at = new Date().toISOString();

  const { data, error } = await auth.db
    .from("applications")
    .update(row)
    .eq("id", id)
    .eq("user_id", auth.viewer.id)
    .select("*");

  if (error) {
    console.error("tracker update failed", error.message);
    return Response.json({ error: "update-failed" }, { status: 502 });
  }
  const updatedRow = (data ?? [])[0] as ApplicationRow | undefined;
  if (!updatedRow) return Response.json({ error: "not-found" }, { status: 404 });
  return Response.json({ application: updatedRow });
}

/** Removing a row he never applied to, or a duplicate. */
export async function DELETE(request: Request): Promise<Response> {
  const auth = await viewerFromRequest(request);
  if (!auth) return unauthorized();

  let body: { id?: string };
  try {
    body = (await request.json()) as { id?: string };
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return Response.json({ error: "missing-id" }, { status: 400 });

  const { error } = await auth.db
    .from("applications")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.viewer.id);

  if (error) {
    console.error("tracker delete failed", error.message);
    return Response.json({ error: "delete-failed" }, { status: 502 });
  }
  return Response.json({ deleted: true });
}
