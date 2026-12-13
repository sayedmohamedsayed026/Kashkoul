#!/usr/bin/env node
/**
 * "A new solution was added" — the one kind of new content a database trigger
 * cannot see.
 *
 * Solutions are markdown files in this repository, so the only moment the site
 * learns about a new one is the build that ships it. This runs after
 * `next build`, on Vercel's production build only, and asks the app to compare
 * the files in this build against the ones it already announced. The app keeps
 * that list and sends the notification; this script never holds a push key.
 *
 * A failed notification is never a failed build: every path here exits 0.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const DIR = join(process.cwd(), "content", "solutions");

function log(message) {
  console.log(`notify:solutions  ${message}`);
}

function readSolutions() {
  if (!existsSync(DIR)) return [];
  return readdirSync(DIR)
    .filter((file) => file.endsWith(".md"))
    .map((file) => {
      const raw = readFileSync(join(DIR, file), "utf8");
      const title = (raw.match(/^title:\s*(.+)$/m)?.[1] ?? file).trim();
      return { slug: file.replace(/\.md$/, ""), title };
    });
}

async function webhookSecret(url, key) {
  const response = await fetch(`${url}/rest/v1/push_config?select=key,value&key=eq.webhook_secret`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!response.ok) return null;
  const rows = await response.json();
  const value = Array.isArray(rows) ? rows[0]?.value : null;
  return typeof value === "string" && value.length > 0 ? value : null;
}

async function main() {
  // A preview build must never notify his phone about work that is not live.
  if (process.env.VERCEL_ENV !== "production") {
    log("skip  not a production build");
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const app = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://kashkouly.vercel.app").replace(/\/+$/, "");
  if (!url || !key) {
    log("skip  no Supabase service key in this build");
    return;
  }

  const solutions = readSolutions();
  if (solutions.length === 0) {
    log("skip  no solution files");
    return;
  }

  const secret = await webhookSecret(url, key);
  if (!secret) {
    log("skip  push_config has no webhook_secret yet");
    return;
  }

  const response = await fetch(`${app}/api/push/new-solution`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-push-secret": secret },
    body: JSON.stringify({ solutions }),
  });

  if (!response.ok) {
    log(`skip  the app answered ${response.status} (it may not have the route yet)`);
    return;
  }

  const result = await response.json().catch(() => ({}));
  log(`done  ${JSON.stringify(result)}`);
}

main().catch((error) => {
  log(`skip  ${error instanceof Error ? error.message : String(error)}`);
});
