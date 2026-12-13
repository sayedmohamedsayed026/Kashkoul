import { serviceDb } from "@/lib/push";
import { viewerFromRequest } from "@/lib/tracker-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The one device that said yes, saved where a redeploy cannot lose it.
 *
 * Who may call this: the tracker's own account, with its session token, the
 * same door /api/tracker uses. A notification that says who replied to a job
 * application is private, so the list of devices that receive it has to be
 * private too. The public key cannot write here at all.
 */

type Body = {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
  label?: string;
};

function unauthorized(): Response {
  return Response.json({ error: "unauthorized" }, { status: 401 });
}

export async function POST(request: Request): Promise<Response> {
  const auth = await viewerFromRequest(request);
  if (!auth) return unauthorized();

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }

  const endpoint = (body.endpoint ?? "").trim();
  const p256dh = (body.keys?.p256dh ?? "").trim();
  const authKey = (body.keys?.auth ?? "").trim();
  if (!endpoint.startsWith("https://") || !p256dh || !authKey) {
    return Response.json({ error: "bad-subscription" }, { status: 400 });
  }

  const db = serviceDb();
  if (!db) {
    return Response.json(
      { error: "setup", message: "SUPABASE_SERVICE_ROLE_KEY is not set on the server." },
      { status: 503 },
    );
  }

  const now = new Date().toISOString();
  const { error } = await db.from("push_subscriptions").upsert(
    {
      endpoint,
      p256dh,
      auth: authKey,
      label: (body.label ?? "").trim().slice(0, 60) || null,
      user_agent: (request.headers.get("user-agent") ?? "").slice(0, 300) || null,
      last_seen_at: now,
      failed_at: null,
      last_error: null,
    },
    { onConflict: "endpoint" },
  );

  if (error) {
    console.error("push subscribe: save failed", error.message);
    return Response.json({ error: "save-failed", detail: error.message }, { status: 502 });
  }

  const { count } = await db
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true });

  return Response.json({ subscribed: true, devices: count ?? 1 });
}

/** Turning notifications off on this device, or on every device. */
export async function DELETE(request: Request): Promise<Response> {
  const auth = await viewerFromRequest(request);
  if (!auth) return unauthorized();

  let body: { endpoint?: string; all?: boolean };
  try {
    body = (await request.json()) as { endpoint?: string; all?: boolean };
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }

  const db = serviceDb();
  if (!db) return Response.json({ error: "setup" }, { status: 503 });

  const query = db.from("push_subscriptions").delete();
  const { error } =
    body.all === true
      ? await query.neq("id", "00000000-0000-0000-0000-000000000000")
      : await query.eq("endpoint", (body.endpoint ?? "").trim());

  if (error) {
    console.error("push subscribe: delete failed", error.message);
    return Response.json({ error: "delete-failed" }, { status: 502 });
  }

  const { count } = await db
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true });

  return Response.json({ subscribed: false, devices: count ?? 0 });
}
