import { envValue } from "@/lib/env";
import { dailyPayload, recordReplies } from "@/lib/push-daily";
import { logPush, sendPush, sentRecently, serviceDb, setConfigValue } from "@/lib/push";
import type { ApplicationRow } from "@/lib/tracker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The morning message.
 *
 * Once a day Vercel calls this (see vercel.json). It reads the inbox for a
 * reply from every company still waiting, records the ones that answered, then
 * sends one Arabic notification with the whole picture.
 *
 * Nothing here sends mail or changes a message: the Gmail scope is read-only,
 * and the only write is marking a row as answered.
 */

function presentedSecret(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  if (header.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  // A manual run from the phone: /api/push/daily?key=...
  return new URL(request.url).searchParams.get("key") ?? "";
}

export async function GET(request: Request): Promise<Response> {
  const secret = envValue("CRON_SECRET");
  const presented = presentedSecret(request);
  if (!secret || presented.length !== secret.length || presented !== secret) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const db = serviceDb();
  if (!db) {
    return Response.json(
      { error: "setup", message: "SUPABASE_SERVICE_ROLE_KEY is not set on the server." },
      { status: 503 },
    );
  }

  const { data, error } = await db
    .from("applications")
    .select("*")
    .eq("hidden", false)
    .order("applied_at", { ascending: false });

  if (error) {
    console.error("daily: cannot read applications", error.message);
    return Response.json({ error: "read-failed", detail: error.message }, { status: 502 });
  }

  const rows = (data ?? []) as ApplicationRow[];
  // His morning, not the server's: the summary is dated in Cairo time.
  const todayISO = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  const force = new URL(request.url).searchParams.get("force") === "1";

  if (!force && (await sentRecently("daily", todayISO, 60 * 18))) {
    return Response.json({ skipped: "already-sent-today", date: todayISO });
  }

  const scan = await recordReplies(db, rows);

  // The morning summary is written elsewhere now and posted to
  // /api/push/summary. Without an inbox of our own there is nothing honest to
  // say this morning, so this job says nothing at all rather than guessing.
  if (scan.gmail === "not-connected" && !force) {
    return Response.json({ skipped: "no-summary", date: todayISO });
  }
  const updated = scan.found.length
    ? rows.map((row) => {
        const hit = scan.found.find((item) => item.id === row.id);
        return hit ? { ...row, replied: true, replied_at: hit.at, reply_kind: hit.kind } : row;
      })
    : rows;

  const payload = dailyPayload(updated, todayISO, scan);
  const result = await sendPush(payload);
  await logPush({ kind: "daily", payload, result, dedupeKey: todayISO });
  await setConfigValue("daily_last_run", new Date().toISOString());

  return Response.json({
    date: todayISO,
    gmail: scan.gmail,
    checked: scan.checked,
    replies: scan.found.map((item) => ({ company: item.company, at: item.at, kind: item.kind })),
    title: payload.title,
    body: payload.body,
    ...result,
  });
}
