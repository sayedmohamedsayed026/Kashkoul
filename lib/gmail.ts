import { envValue } from "./env";
import { configValue, setConfigValue } from "./push";

/**
 * Reading his inbox, and only reading it.
 *
 * The daily job needs one question answered: did this company write back? That
 * needs the Gmail read scope and nothing else. There is no send here, no
 * modify, no delete: the token this file stores could not send mail even if
 * something asked it to.
 *
 * The refresh token lives in push_config (server only, service key only), not
 * in the repository and not in the browser.
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly openid email";

export type MailSummary = {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  /** The Date header as Gmail reports it, ISO when it parses. */
  date: string;
  snippet: string;
};

function siteUrl(): string {
  return (envValue("NEXT_PUBLIC_SITE_URL") ?? "https://kashkouly.vercel.app").replace(/\/+$/, "");
}

export function googleConfigured(): boolean {
  return Boolean(envValue("GOOGLE_CLIENT_ID") && envValue("GOOGLE_CLIENT_SECRET"));
}

/** The consent page the owner is sent to once, when he connects his inbox. */
export function consentUrl(state: string): string | null {
  const clientId = envValue("GOOGLE_CLIENT_ID");
  if (!clientId) return null;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${siteUrl()}/api/push/gmail/callback`,
    response_type: "code",
    scope: GMAIL_SCOPE,
    access_type: "offline",
    // Without this Google returns a refresh token only the first time ever.
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

/** Swap the one-time code for the long-lived refresh token, and keep it. */
export async function exchangeCode(code: string): Promise<{ ok: boolean; email: string | null; detail?: string }> {
  const clientId = envValue("GOOGLE_CLIENT_ID");
  const clientSecret = envValue("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) return { ok: false, email: null, detail: "google-not-configured" };

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: `${siteUrl()}/api/push/gmail/callback`,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("gmail: code exchange failed", response.status, detail.slice(0, 300));
    return { ok: false, email: null, detail: `exchange-${response.status}` };
  }

  const data = (await response.json()) as { refresh_token?: string; access_token?: string; id_token?: string };
  if (!data.refresh_token) {
    // Google omits it when the grant already exists and prompt=consent was not honoured.
    return { ok: false, email: null, detail: "no-refresh-token" };
  }

  await setConfigValue("gmail_refresh_token", data.refresh_token);
  await setConfigValue("gmail_connected_at", new Date().toISOString());

  const email = await whoAmI(data.access_token ?? null);
  if (email) await setConfigValue("gmail_account", email);
  return { ok: true, email };
}

async function whoAmI(accessToken: string | null): Promise<string | null> {
  if (!accessToken) return null;
  const response = await fetch(`${API}/profile`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { emailAddress?: string };
  return data.emailAddress ?? null;
}

/** A short-lived access token, minted from the stored refresh token. */
export async function gmailAccessToken(): Promise<string | null> {
  const clientId = envValue("GOOGLE_CLIENT_ID");
  const clientSecret = envValue("GOOGLE_CLIENT_SECRET");
  const refreshToken = await configValue("gmail_refresh_token");
  if (!clientId || !clientSecret || !refreshToken) return null;

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("gmail: token refresh failed", response.status, detail.slice(0, 300));
    return null;
  }
  const data = (await response.json()) as { access_token?: string };
  return data.access_token ?? null;
}

export async function gmailConnected(): Promise<{ connected: boolean; account: string | null; since: string | null }> {
  const [token, account, since] = await Promise.all([
    configValue("gmail_refresh_token"),
    configValue("gmail_account"),
    configValue("gmail_connected_at"),
  ]);
  return { connected: Boolean(token), account, since };
}

/** Newest messages matching one Gmail query, headers only. */
export async function searchMessages(token: string, query: string, max = 3): Promise<MailSummary[]> {
  const params = new URLSearchParams({ q: query, maxResults: String(max) });
  const list = await fetch(`${API}/messages?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!list.ok) {
    console.error("gmail: search failed", list.status, query);
    return [];
  }
  const listed = (await list.json()) as { messages?: { id?: string; threadId?: string }[] };
  const ids = (listed.messages ?? []).map((item) => item.id).filter((id): id is string => Boolean(id));

  const messages = await Promise.all(
    ids.map(async (id) => {
      const one = await fetch(
        `${API}/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
      );
      if (!one.ok) return null;
      const data = (await one.json()) as {
        id?: string;
        threadId?: string;
        snippet?: string;
        internalDate?: string;
        payload?: { headers?: { name?: string; value?: string }[] };
      };
      const headers = new Map(
        (data.payload?.headers ?? []).map((header) => [(header.name ?? "").toLowerCase(), header.value ?? ""]),
      );
      const stamp = data.internalDate ? new Date(Number(data.internalDate)).toISOString() : "";
      return {
        id: data.id ?? id,
        threadId: data.threadId ?? "",
        from: headers.get("from") ?? "",
        subject: headers.get("subject") ?? "",
        date: stamp || (headers.get("date") ?? ""),
        snippet: data.snippet ?? "",
      } satisfies MailSummary;
    }),
  );

  return messages.filter((item): item is MailSummary => item !== null);
}

/**
 * The query that answers "did they write back": anything from their domain, or
 * from a sender carrying their name, after the day it was sent. Read-only, and
 * Gmail's own index does the filtering.
 */
export function replyQueryFor(row: { company: string; company_domain: string | null; applied_at: string }): string {
  const after = row.applied_at.slice(0, 10).replace(/-/g, "/");
  const parts: string[] = [];
  if (row.company_domain) parts.push(`from:${row.company_domain}`);
  const name = row.company.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  if (name.length >= 4) parts.push(`from:"${name}"`);
  const from = parts.length > 0 ? `(${parts.join(" OR ")}) ` : "";
  return `${from}after:${after} -in:chats`;
}

export type ReplyKind = "interview" | "rejection" | "reply";

const INTERVIEW = /(interview|schedule a call|book a (call|time)|availability|assessment|technical test|next steps|مقابلة|اختبار|موعد)/i;
const REJECTION = /(unfortunately|regret to inform|not (been )?(selected|successful)|not moving forward|decided to (move forward|proceed) with other|other candidates|position has been filled|لم نتمكن|نعتذر|غير مناسب|تم اختيار)/i;

/** What kind of answer it is, from the words that usually say it. */
export function classifyReply(subject: string, snippet: string): ReplyKind {
  const text = `${subject} ${snippet}`;
  if (INTERVIEW.test(text)) return "interview";
  if (REJECTION.test(text)) return "rejection";
  return "reply";
}
