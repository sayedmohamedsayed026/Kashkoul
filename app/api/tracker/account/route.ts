import { envValue } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Creates the one account this tracker ever has, then the door shuts.
 *
 * Sign-up runs here rather than in the browser for two reasons: Supabase would
 * otherwise email a confirmation link he has to hunt for, and a public sign-up
 * endpoint lets anyone else create an account. This route refuses the moment a
 * user exists, and the database trigger in 0002 refuses any other email even if
 * someone calls Supabase directly.
 */
export async function POST(request: Request): Promise<Response> {
  const url = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    return Response.json(
      { error: "setup", message: "إنشاء الحساب محتاج SUPABASE_SERVICE_ROLE_KEY على السيرفر." },
      { status: 503 },
    );
  }

  let body: { email?: string; password?: string };
  try {
    body = (await request.json()) as { email?: string; password?: string };
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }

  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  if (!email.includes("@") || email.length < 5) {
    return Response.json({ error: "bad-email" }, { status: 400 });
  }
  if (password.length < 8) {
    return Response.json({ error: "short-password" }, { status: 400 });
  }

  const admin = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };

  const existing = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=1`, {
    headers: admin,
    cache: "no-store",
  });
  if (!existing.ok) {
    console.error("tracker account: cannot list users", existing.status);
    return Response.json({ error: "setup" }, { status: 502 });
  }
  const listed = (await existing.json()) as { users?: unknown[]; total?: number };
  const count = listed.total ?? listed.users?.length ?? 0;
  if (count > 0) {
    return Response.json({ error: "closed" }, { status: 403 });
  }

  const created = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: { ...admin, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!created.ok) {
    const detail = await created.text().catch(() => "");
    console.error("tracker account: create failed", created.status, detail.slice(0, 300));
    return Response.json({ error: "create-failed" }, { status: 502 });
  }

  // Remember the one address allowed to exist, so the trigger can refuse the
  // rest. Best effort: an account without it still works, it is just looser.
  const configured = await fetch(`${url}/rest/v1/tracker_config`, {
    method: "POST",
    headers: { ...admin, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: true, owner_email: email }),
  });
  if (!configured.ok) {
    console.warn("tracker account: owner not recorded", configured.status);
  }

  return Response.json({ created: true, email });
}
