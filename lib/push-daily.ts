import type { SupabaseClient } from "@supabase/supabase-js";

import { classifyReply, gmailAccessToken, replyQueryFor, searchMessages } from "./gmail";
import type { PushPayload } from "./push";
import { daysBetween, isDraft, type ApplicationRow } from "./tracker";

/**
 * The morning message: who answered, who is still quiet, and for how long.
 *
 * Two steps, in this order:
 *   1. look in the inbox for a message from each company still waiting, and
 *      record the ones that wrote back (that is the only write to the tracker
 *      this job ever makes, and it only ever sets "they replied");
 *   2. describe the whole list in one short Arabic message.
 *
 * If the inbox cannot be read, step 2 still happens with what the tracker
 * already knows: a morning summary that is a day stale beats no summary, and
 * the message says so instead of pretending.
 */

export type ReplyFound = { id: string; company: string; at: string; kind: string; subject: string };

export type ReplyScan = {
  found: ReplyFound[];
  gmail: "ok" | "not-connected" | "failed";
  checked: number;
};

export async function recordReplies(db: SupabaseClient, rows: ApplicationRow[]): Promise<ReplyScan> {
  const waiting = rows.filter((row) => !row.replied && !isDraft(row));
  if (waiting.length === 0) return { found: [], gmail: "ok", checked: 0 };

  const token = await gmailAccessToken();
  if (!token) return { found: [], gmail: "not-connected", checked: 0 };

  const found: ReplyFound[] = [];
  let failed = false;

  for (const row of waiting) {
    const messages = await searchMessages(token, replyQueryFor(row), 3);
    if (messages.length === 0) continue;

    const hit = messages[0];
    if (!hit) continue;
    const kind = classifyReply(hit.subject, hit.snippet);
    const at = (hit.date ? new Date(hit.date) : new Date()).toISOString().slice(0, 10);

    const { error } = await db
      .from("applications")
      .update({
        replied: true,
        replied_at: at,
        reply_kind: kind,
        source_email_id: hit.id,
        source_subject: hit.subject.slice(0, 300),
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);

    if (error) {
      failed = true;
      console.error("daily: cannot mark a reply", row.company, error.message);
      continue;
    }
    found.push({ id: row.id, company: row.company, at, kind, subject: hit.subject });
  }

  return { found, gmail: failed ? "failed" : "ok", checked: waiting.length };
}

function short(company: string): string {
  return company.length > 24 ? `${company.slice(0, 23)}…` : company;
}

function kindLabel(kind: string | null): string {
  if (kind === "interview") return "مقابلة";
  if (kind === "rejection") return "رفض";
  return "رد";
}

function waited(days: number): string {
  if (days <= 0) return "النهاردة";
  if (days === 1) return "يوم";
  if (days === 2) return "يومين";
  if (days <= 10) return `${days} أيام`;
  return `${days} يوم`;
}

/** The one message of the day. */
export function dailyPayload(rows: ApplicationRow[], todayISO: string, scan: ReplyScan): PushPayload {
  const sent = rows.filter((row) => !isDraft(row));
  const replied = sent
    .filter((row) => row.replied)
    .sort((a, b) => (b.replied_at ?? b.applied_at).localeCompare(a.replied_at ?? a.applied_at));
  const waiting = sent
    .filter((row) => !row.replied)
    .sort((a, b) => daysBetween(b.applied_at, todayISO) - daysBetween(a.applied_at, todayISO));
  const drafts = rows.filter(isDraft);

  const repliedLine =
    replied.length === 0
      ? "مفيش ردود لسه"
      : `ردّوا: ${replied
          .slice(0, 3)
          .map((row) => `${short(row.company)} (${kindLabel(row.reply_kind)})`)
          .join("، ")}${replied.length > 3 ? ` +${replied.length - 3}` : ""}`;

  const oldest = waiting[0];
  const waitingLine =
    waiting.length === 0
      ? "مفيش حد مستني"
      : `مستني: ${waiting.length}${oldest ? `، أقدمهم ${short(oldest.company)} عدّى ${waited(daysBetween(oldest.applied_at, todayISO))}` : ""}`;

  const newToday = scan.found.length > 0 ? `رد جديد من ${scan.found.slice(0, 2).map((item) => short(item.company)).join("، ")}. ` : "";

  const detailLines: string[] = [];
  detailLines.push(replied.length > 0 ? `ردّوا (${replied.length}):` : "ردّوا: مفيش");
  for (const row of replied.slice(0, 12)) {
    detailLines.push(`• ${row.company} — ${kindLabel(row.reply_kind)}${row.replied_at ? ` في ${row.replied_at}` : ""}`);
  }
  detailLines.push(waiting.length > 0 ? `لسه مستني (${waiting.length}):` : "لسه مستني: مفيش");
  for (const row of waiting.slice(0, 20)) {
    detailLines.push(`• ${row.company} — عدّى ${waited(daysBetween(row.applied_at, todayISO))}`);
  }
  if (drafts.length > 0) {
    detailLines.push(`مسودات لسه مابعتهاش (${drafts.length}): ${drafts.map((row) => row.company).join("، ")}`);
  }

  return {
    title: `متابعة التقديمات — ${waiting.length > 0 ? `${waiting.length} لسه مستني` : "كله ردّ"}`,
    body: `${newToday}${repliedLine}. ${waitingLine}.`,
    detail: detailLines.join("\n"),
    url: "/tracker",
    tag: "kashkoul-daily",
  };
}

/**
 * The same message, from a summary someone else worked out.
 *
 * The app cannot read his inbox on its own, so whoever can posts the list here
 * and this turns it into the one notification. Nothing about where the list
 * came from reaches the phone: it is the same shape of message either way.
 */
export type SummaryInput = {
  date: string;
  replied: { company: string; role?: string | null; kind?: string | null; at?: string | null }[];
  waiting: { company: string; role?: string | null; days?: number | null }[];
  drafts?: string[];
  note?: string;
};

export function summaryPayload(input: SummaryInput, todayISO: string): PushPayload {
  const replied = input.replied ?? [];
  const waiting = [...(input.waiting ?? [])].sort((a, b) => (b.days ?? -1) - (a.days ?? -1));
  const drafts = input.drafts ?? [];

  const repliedLine =
    replied.length === 0
      ? "مفيش ردود لسه"
      : `ردّوا: ${replied
          .slice(0, 3)
          .map((item) => `${short(item.company)} (${kindLabel(item.kind ?? null)})`)
          .join("، ")}${replied.length > 3 ? ` +${replied.length - 3}` : ""}`;

  const oldest = waiting[0];
  const waitingLine =
    waiting.length === 0
      ? "مفيش حد مستني"
      : `مستني: ${waiting.length}${
          oldest && typeof oldest.days === "number"
            ? `، أقدمهم ${short(oldest.company)} عدّى ${waited(oldest.days)}`
            : ""
        }`;

  const detailLines: string[] = [];
  detailLines.push(replied.length > 0 ? `ردّوا (${replied.length}):` : "ردّوا: مفيش");
  for (const item of replied.slice(0, 12)) {
    detailLines.push(`• ${item.company} — ${kindLabel(item.kind ?? null)}${item.at ? ` في ${item.at}` : ""}`);
  }
  detailLines.push(waiting.length > 0 ? `لسه مستني (${waiting.length}):` : "لسه مستني: مفيش");
  for (const item of waiting.slice(0, 20)) {
    detailLines.push(`• ${item.company} — ${typeof item.days === "number" ? `عدّى ${waited(item.days)}` : "مستني"}`);
  }
  if (drafts.length > 0) detailLines.push(`مسودات لسه مابعتهاش (${drafts.length}): ${drafts.join("، ")}`);

  return {
    title: `متابعة التقديمات — ${waiting.length > 0 ? `${waiting.length} لسه مستني` : "كله ردّ"}`,
    body: `${repliedLine}. ${waitingLine}.${input.note ? ` ${input.note}` : ""}`,
    detail: detailLines.join("\n"),
    url: "/tracker",
    tag: "kashkoul-daily",
  };
}
