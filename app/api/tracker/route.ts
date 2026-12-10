import { viewerFromRequest } from "@/lib/tracker-auth";
import type { ApplicationRow } from "@/lib/tracker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FIELDS = [
  "company",
  "company_domain",
  "role",
  "applied_at",
  "channel",
  "source_email_id",
  "source_subject",
  "replied",
  "replied_at",
  "reply_kind",
  "field",
  "field_inferred",
  "stack",
  "stack_inferred",
  "stack_source",
  "notes",
  "hidden",
] as const;

type ImportItem = Partial<Pick<ApplicationRow, (typeof FIELDS)[number]>> & { company?: string };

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

/** Everything this user has applied to, newest first. */
export async function GET(request: Request): Promise<Response> {
  const auth = await viewerFromRequest(request);
  if (!auth) return unauthorized();

  const { data, error } = await auth.db
    .from("applications")
    .select("*")
    .eq("hidden", false)
    .order("applied_at", { ascending: false });

  if (error) {
    console.error("tracker list failed", error.message);
    return Response.json({ error: "list-failed" }, { status: 502 });
  }
  return Response.json({ applications: (data ?? []) as ApplicationRow[] });
}

/**
 * Import from sent mail. Idempotent on the sent message id, so running it again
 * updates the row it already made instead of adding a second one. Inferred
 * company facts never overwrite something he edited by hand.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = await viewerFromRequest(request);
  if (!auth) return unauthorized();

  let body: { applications?: ImportItem[] };
  try {
    body = (await request.json()) as { applications?: ImportItem[] };
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }

  const items = Array.isArray(body.applications) ? body.applications : [];
  if (items.length === 0) return Response.json({ imported: 0, updated: 0 });

  let imported = 0;
  let updated = 0;

  for (const item of items) {
    const row = pick(item as Record<string, unknown>);
    if (!row.company || !row.applied_at) continue;

    const sourceId = typeof row.source_email_id === "string" ? row.source_email_id : null;
    const existing = sourceId
      ? await auth.db
          .from("applications")
          .select("id, field_inferred, stack_inferred")
          .eq("user_id", auth.viewer.id)
          .eq("source_email_id", sourceId)
          .maybeSingle()
      : { data: null, error: null };

    if (existing.error) {
      console.error("tracker import lookup failed", existing.error.message);
      continue;
    }

    if (existing.data) {
      const keep = existing.data as { id: string; field_inferred: boolean; stack_inferred: boolean };
      // A value he edited is his, not the importer's.
      if (!keep.field_inferred) {
        delete row.field;
        delete row.field_inferred;
      }
      if (!keep.stack_inferred) {
        delete row.stack;
        delete row.stack_inferred;
        delete row.stack_source;
      }
      const { error } = await auth.db
        .from("applications")
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq("id", keep.id)
        .eq("user_id", auth.viewer.id);
      if (error) console.error("tracker import update failed", error.message);
      else updated += 1;
    } else {
      const { error } = await auth.db
        .from("applications")
        .insert({ ...row, user_id: auth.viewer.id });
      if (error) console.error("tracker import insert failed", error.message);
      else imported += 1;
    }
  }

  return Response.json({ imported, updated });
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
  delete row.source_email_id;
  delete row.source_subject;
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
