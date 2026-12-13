import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import webpush from "web-push";

import { envValue } from "./env";

/**
 * Web Push, server side.
 *
 * One notification is a small JSON object the service worker shows. Everything
 * here is deliberately boring: read every device that said yes, hand each one
 * the same body, delete the ones the push service says are gone.
 *
 * The keys are VAPID keys: the public half is in the page that subscribes, the
 * private half only ever lives on the server. Both come from the environment,
 * never from the repository.
 */

/** What one notification carries. */
export type PushPayload = {
  title: string;
  body: string;
  /** Where a tap lands, relative to the site. */
  url?: string;
  /** A repeat with the same tag replaces the first one instead of stacking. */
  tag?: string;
  /** The long version of the same message, shown on the notifications page. */
  detail?: string;
};

export type PushResult = { sent: number; removed: number; failed: number };

type SubscriptionRow = { id: string; endpoint: string; p256dh: string; auth: string };

let vapidReady = false;

export function pushConfigured(): boolean {
  const publicKey = envValue("NEXT_PUBLIC_VAPID_PUBLIC_KEY");
  const privateKey = envValue("VAPID_PRIVATE_KEY");
  if (!publicKey || !privateKey) return false;
  if (!vapidReady) {
    try {
      webpush.setVapidDetails(vapidSubject(), publicKey, privateKey);
      vapidReady = true;
    } catch (error) {
      console.error("push: VAPID keys are not usable", (error as Error).message);
      return false;
    }
  }
  return true;
}

function vapidSubject(): string {
  return envValue("VAPID_SUBJECT") ?? "mailto:sayedmohamedsayed026@gmail.com";
}

/** The service key client: the only thing that may read or write push rows. */
export function serviceDb(): SupabaseClient | null {
  const url = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const key = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Send one notification to every device that enabled them. */
export async function sendPush(payload: PushPayload): Promise<PushResult> {
  const result: PushResult = { sent: 0, removed: 0, failed: 0 };
  const db = serviceDb();
  if (!db || !pushConfigured()) return result;

  const { data, error } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth");
  if (error) {
    console.error("push: cannot read subscriptions", error.message);
    return result;
  }

  const rows = (data ?? []) as SubscriptionRow[];
  const body = JSON.stringify(payload);
  const gone: string[] = [];

  await Promise.all(
    rows.map(async (row) => {
      try {
        await webpush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          body,
          { TTL: 60 * 60 * 12, urgency: "normal" },
        );
        result.sent += 1;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        // 404 and 410 mean the browser dropped the subscription: it is not a
        // failure to retry, it is a row to forget.
        if (status === 404 || status === 410) {
          gone.push(row.id);
          result.removed += 1;
          return;
        }
        result.failed += 1;
        console.error("push: send failed", status ?? "-", (error as Error).message);
      }
    }),
  );

  if (gone.length > 0) {
    const { error: deleteError } = await db.from("push_subscriptions").delete().in("id", gone);
    if (deleteError) console.error("push: cannot drop dead subscriptions", deleteError.message);
  }

  return result;
}

/** One row per send, so the page can say what arrived and a rerun can tell it already ran. */
export async function logPush(entry: {
  kind: string;
  payload: PushPayload;
  result: PushResult;
  dedupeKey?: string;
}): Promise<void> {
  const db = serviceDb();
  if (!db) return;
  const { error } = await db.from("push_log").insert({
    kind: entry.kind,
    title: entry.payload.title,
    body: entry.payload.body,
    detail: entry.payload.detail ?? null,
    dedupe_key: entry.dedupeKey ?? null,
    sent: entry.result.sent,
    removed: entry.result.removed,
    failed: entry.result.failed,
  });
  if (error) console.error("push: cannot write the log", error.message);
}

/** True when this exact thing was announced a moment ago (a retried call, a double trigger). */
export async function sentRecently(kind: string, dedupeKey: string, minutes = 30): Promise<boolean> {
  const db = serviceDb();
  if (!db) return false;
  const since = new Date(Date.now() - minutes * 60_000).toISOString();
  const { data, error } = await db
    .from("push_log")
    .select("id")
    .eq("kind", kind)
    .eq("dedupe_key", dedupeKey)
    .gte("created_at", since)
    .limit(1);
  if (error) {
    console.error("push: cannot check the log", error.message);
    return false;
  }
  return (data ?? []).length > 0;
}

/** A server-side value (the app URL, the webhook secret, the Gmail token). */
export async function configValue(key: string): Promise<string | null> {
  const db = serviceDb();
  if (!db) return null;
  const { data, error } = await db.from("push_config").select("value").eq("key", key).maybeSingle();
  if (error) {
    console.error("push: cannot read config", key, error.message);
    return null;
  }
  return (data as { value: string | null } | null)?.value ?? null;
}

export async function setConfigValue(key: string, value: string): Promise<boolean> {
  const db = serviceDb();
  if (!db) return false;
  const { error } = await db
    .from("push_config")
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) {
    console.error("push: cannot write config", key, error.message);
    return false;
  }
  return true;
}

/**
 * The two values the database trigger needs, created the first time anything
 * asks for them.
 *
 * The trigger reads app_url and webhook_secret from push_config; writing them
 * here means pasting the migration is the only manual step, and the first time
 * he opens the notifications page the wiring finishes itself. Both are written
 * once and never overwritten, so a secret that already works stays put.
 */
export async function ensurePushConfig(): Promise<void> {
  const db = serviceDb();
  if (!db) return;

  const { data } = await db.from("push_config").select("key, value").in("key", ["app_url", "webhook_secret"]);
  const rows = (data ?? []) as { key: string; value: string | null }[];
  const have = new Map(rows.map((row) => [row.key, row.value]));

  const appUrl = envValue("NEXT_PUBLIC_SITE_URL") ?? "https://kashkouly.vercel.app";
  const writes: { key: string; value: string }[] = [];
  if (!have.get("app_url")) writes.push({ key: "app_url", value: appUrl.replace(/\/+$/, "") });
  if (!have.get("webhook_secret")) {
    writes.push({ key: "webhook_secret", value: crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "") });
  }
  if (writes.length === 0) return;

  const now = new Date().toISOString();
  const { error } = await db
    .from("push_config")
    .upsert(writes.map((row) => ({ ...row, updated_at: now })), { onConflict: "key", ignoreDuplicates: true });
  if (error) console.error("push: cannot write the trigger config", error.message);
}

/**
 * The header the database trigger sends. It is compared against the value in
 * push_config, so the two can only ever agree if both were set on the server.
 */
export async function webhookSecretMatches(presented: string): Promise<boolean> {
  if (!presented) return false;
  const expected = await configValue("webhook_secret");
  if (!expected || expected.length !== presented.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ presented.charCodeAt(i);
  }
  return diff === 0;
}
