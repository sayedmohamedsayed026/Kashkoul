import { envValue } from "@/lib/env";
import { summaryPayload, type SummaryInput } from "@/lib/push-daily";
import { logPush, sendPush, sentRecently, serviceDb } from "@/lib/push";
import type { ApplicationRow } from "@/lib/tracker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The morning message, written somewhere else.
 *
 * The app has no Gmail client of its own: whoever can already read the inbox
 * works out who replied and who is still waiting, and posts it here. This route
 * turns that into the one Arabic notification and, where it can, marks the rows
 * it mentions as answered.
 *
 * POST /api/push/summary
 *   Authorization: Bearer $CRON_SECRET
 *   {
 *     "date": "2026-12-14",                       optional, the Cairo day
 *     "replied": [{"company":"Pylon","role":"…","kind":"interview","at":"2026-12-14"}],
 *     "waiting": [{"company":"USYTech","role":"…","days":2}],
 *     "drafts": ["IQVIA"],
 *     "note": "سطر اختياري في آخر الرسالة",
 *     "force": false                              resend even if today already went out
 *   }
 */

function authorized(request: Request): boolean {
  const secret = envValue("CRON_SECRET");
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const presented = header.toLowerCase().startsWith("bearer ")
    ? header.slice(7).trim()
    : new URL(request.url).searchParams.get("key") ?? "";
  if (presented.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < secret.length; i += 1) diff |= secret.charCodeAt(i) ^ presented.charCodeAt(i);
  return diff === 0;
}

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function list(value: unknown, limit: number): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null).slice(0, limit)
    : [];
}

export async function POST(request: Request): Promise<Response> {
  if (!authorized(request)) return Response.json({ error: "unauthorized" }, { status: 401 });

  let body: SummaryInput & { force?: boolean };
  try {
    body = (await request.json()) as SummaryInput & { force?: boolean };
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }

  const todayISO = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date ?? "") ? (body.date as string) : todayISO;

  const replied = list(body.replied, 40)
    .map((item) => ({
      company: text(item.company, 120),
      role: text(item.role, 120) || null,
      kind: text(item.kind, 20) || null,
      at: /^\d{4}-\d{2}-\d{2}$/.test(String(item.at ?? "")) ? String(item.at) : date,
    }))
    .filter((item) => item.company.length > 0);

  const waiting = list(body.waiting, 60)
    .map((item) => ({
      company: text(item.company, 120),
      role: text(item.role, 120) || null,
      days: Number.isFinite(Number(item.days)) ? Math.max(0, Math.round(Number(item.days))) : null,
    }))
    .filter((item) => item.company.length > 0);

  const drafts = Array.isArray(body.drafts)
    ? body.drafts
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 40)
    : [];

  if (replied.length === 0 && waiting.length === 0 && drafts.length === 0) {
    return Response.json({ error: "empty-summary" }, { status: 400 });
  }

  if (body.force !== true && (await sentRecently("daily", date, 60 * 18))) {
    return Response.json({ skipped: "already-sent-today", date });
  }

  // Keep the tracker honest: a company that answered is answered there too.
  const db = serviceDb();
  const marked: string[] = [];
  if (db && replied.length > 0) {
    const { data } = await db.from("applications").select("id, company, role, replied").eq("hidden", false);
    const rows = (data ?? []) as Pick<ApplicationRow, "id" | "company" | "role" | "replied">[];
    for (const item of replied) {
      const match = rows.find(
        (row) =>
          row.company.toLowerCase() === item.company.toLowerCase() &&
          (!item.role || (row.role ?? "").toLowerCase() === item.role.toLowerCase()),
      );
      if (!match || match.replied) continue;
      const { error } = await db
        .from("applications")
        .update({
          replied: true,
          replied_at: item.at,
          reply_kind: item.kind === "interview" || item.kind === "rejection" ? item.kind : "reply",
          updated_at: new Date().toISOString(),
        })
        .eq("id", match.id);
      if (error) console.error("summary: cannot mark a reply", item.company, error.message);
      else marked.push(item.company);
    }
  }

  const payload = summaryPayload({ date, replied, waiting, drafts, note: text(body.note, 200) }, date);
  const result = await sendPush(payload);
  await logPush({ kind: "daily", payload, result, dedupeKey: date });

  return Response.json({ date, title: payload.title, body: payload.body, marked, ...result });
}
