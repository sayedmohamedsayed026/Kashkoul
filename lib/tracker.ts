/** One row of public.applications, exactly as Postgres returns it. */
export type ApplicationRow = {
  id: string;
  user_id: string;
  company: string;
  company_domain: string | null;
  role: string | null;
  applied_at: string;
  channel: string;
  source_email_id: string | null;
  source_subject: string | null;
  replied: boolean;
  replied_at: string | null;
  reply_kind: string | null;
  field: string | null;
  field_inferred: boolean;
  stack: string[];
  stack_inferred: boolean;
  stack_source: string | null;
  notes: string | null;
  hidden: boolean;
  created_at: string;
  updated_at: string;
};

/** Whole days from one calendar date to another, ignoring the clock. */
export function daysBetween(fromISO: string, toISO: string): number {
  const from = Date.parse(`${fromISO.slice(0, 10)}T00:00:00Z`);
  const to = Date.parse(`${toISO.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

/** A row can exist before it is sent: a draft is not waiting on anyone. */
export function isDraft(row: ApplicationRow): boolean {
  return row.channel === "draft";
}

/** The one line that answers "what happened with this one". */
export function replyState(row: ApplicationRow, todayISO: string): string {
  if (isDraft(row)) return "مسودة، لسه مابعتهاش";
  const days = daysBetween(row.applied_at, todayISO);
  if (row.replied) {
    if (row.reply_kind === "rejection") return "ردّوا: رفض";
    if (row.reply_kind === "interview") return "ردّوا: مقابلة";
    return "ردّوا";
  }
  if (days === 0) return "قدمت النهاردة، مستني";
  if (days === 1) return "مستني، عدّى يوم";
  if (days === 2) return "مستني، عدّى يومين";
  if (days <= 10) return `مستني، عدّى ${days} أيام`;
  return `مردّوش، عدّى ${days} يوم`;
}
