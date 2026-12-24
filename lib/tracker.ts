/** What he can record himself: the outcome, once he knows it. */
export const APPLICATION_STATUSES = ["waiting", "interview", "rejected", "accepted"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Where a row stands. Every value is one a real row can hold. */
export type ApplicationOutcome = ApplicationStatus | "replied" | "draft";

/** The tabs, in the order the list is worth reading. */
export const OUTCOME_TABS: ApplicationOutcome[] = [
  "waiting",
  "replied",
  "interview",
  "rejected",
  "accepted",
  "draft",
];

export const OUTCOME_LABELS: Record<ApplicationOutcome, string> = {
  waiting: "مستني",
  replied: "ردّوا",
  interview: "مقابلة",
  rejected: "رفض",
  accepted: "قبول",
  draft: "مسودة",
};

/** The tab named in the address bar, or null for no filter and for nonsense. */
export function outcomeFromParam(value: string | null | undefined): ApplicationOutcome | null {
  const wanted = (value ?? "").trim();
  return OUTCOME_TABS.find((outcome) => outcome === wanted) ?? null;
}

/** One row of public.applications, exactly as Postgres returns it. */
export type ApplicationRow = {
  id: string;
  user_id: string;
  company: string;
  company_domain: string | null;
  role: string | null;
  applied_at: string;
  channel: string;
  /** The address the application went to, lowercased. Null on rows that predate it. */
  sent_to: string | null;
  /** What he recorded the outcome as. Null means the row is read from the mail. */
  status: ApplicationStatus | null;
  /** Postgres' verdict: status when he set one, otherwise derived from the mail. */
  outcome: ApplicationOutcome;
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

/**
 * What he typed, as a LIKE pattern, or null when he typed nothing.
 *
 * His text is matched as text: % and _ are wildcards to LIKE, so they are
 * escaped here instead of quietly turning "50%" into "anything after 50".
 * Case does not matter, which is why the caller uses ilike.
 */
export function sentToPattern(input: string): string | null {
  const query = input.trim();
  if (!query) return null;
  return `%${query.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

/**
 * The tracker's own URL with the search and the status tab set as given, and a
 * blank value meaning "that filter is off".
 *
 * Every parameter not named here is carried through untouched, so the search
 * and the tabs compose: picking a tab keeps the search, typing a search keeps
 * the tab, and a filter added to the page later needs one line in the patch.
 */
export function trackerHref(
  params: URLSearchParams | string,
  patch: { to?: string; outcome?: string | null },
): string {
  const next = new URLSearchParams(typeof params === "string" ? params : params.toString());
  if (patch.to !== undefined) {
    const query = patch.to.trim();
    if (query) next.set("to", query);
    else next.delete("to");
  }
  if (patch.outcome !== undefined) {
    if (patch.outcome) next.set("outcome", patch.outcome);
    else next.delete("outcome");
  }
  const search = next.toString();
  return `/tracker${search ? `?${search}` : ""}`;
}

/**
 * The one line that answers "what happened with this one".
 *
 * It reads the outcome, not the raw reply flag, so a row whose state he set by
 * hand says the same thing the tab he finds it under says.
 */
export function replyState(row: ApplicationRow, todayISO: string): string {
  if (row.outcome === "draft") return "مسودة، لسه مابعتهاش";
  if (row.outcome === "accepted") return "قبلوا";
  if (row.outcome === "rejected") return "ردّوا: رفض";
  if (row.outcome === "interview") return "ردّوا: مقابلة";
  if (row.outcome === "replied") return "ردّوا";
  const days = daysBetween(row.applied_at, todayISO);
  if (days === 0) return "قدمت النهاردة، مستني";
  if (days === 1) return "مستني، عدّى يوم";
  if (days === 2) return "مستني، عدّى يومين";
  if (days <= 10) return `مستني، عدّى ${days} أيام`;
  return `مردّوش، عدّى ${days} يوم`;
}
