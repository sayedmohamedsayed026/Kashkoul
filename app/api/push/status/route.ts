import { gmailConnected, googleConfigured } from "@/lib/gmail";
import { pushConfigured, serviceDb } from "@/lib/push";
import { viewerFromRequest } from "@/lib/tracker-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What the notifications page shows: is the sender ready, on how many devices, and what went out last. */
export async function GET(request: Request): Promise<Response> {
  const auth = await viewerFromRequest(request);
  if (!auth) return Response.json({ error: "unauthorized" }, { status: 401 });

  const db = serviceDb();
  const [gmail, last] = await Promise.all([
    gmailConnected(),
    db
      ? db.from("push_log").select("kind, title, sent, created_at").order("created_at", { ascending: false }).limit(1)
      : Promise.resolve({ data: null, error: null }),
  ]);

  const devices = db
    ? (await db.from("push_subscriptions").select("id", { count: "exact", head: true })).count ?? 0
    : 0;

  const lastRow = (Array.isArray(last.data) ? last.data[0] : null) as
    | { kind: string; title: string; sent: number; created_at: string }
    | null;

  return Response.json({
    push: pushConfigured(),
    google: googleConfigured(),
    devices,
    gmail,
    last: lastRow,
  });
}
