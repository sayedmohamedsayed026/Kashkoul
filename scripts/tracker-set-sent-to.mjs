#!/usr/bin/env node
/**
 * Fill in the address each existing application was sent to.
 *
 * Rows written before the tracker knew about addresses have sent_to null, so a
 * search by inbox finds nothing for them. This reads a list of addresses and
 * sets only that column: it never touches company, role, dates, replies or
 * notes, so a wrong entry costs one column and not a row.
 *
 *   node scripts/tracker-set-sent-to.mjs addresses.json            # dry run
 *   node scripts/tracker-set-sent-to.mjs addresses.json --apply
 *
 * addresses.json is an array, one entry per address. An entry finds its row by
 * "id" when it has one, otherwise by "company_domain", otherwise by "company"
 * and, when the company has several rows, "role":
 *   [
 *     { "company_domain": "royal-hr.com", "sent_to": "ats@royal-hr.com" },
 *     { "company": "xAI Technology", "role": "Front-End Developer",
 *       "sent_to": "hr@xai-technology.com" }
 *   ]
 *
 * A row that already holds an address is left alone unless --force is passed,
 * and an entry that matches no row, or matches several with nothing to tell
 * them apart, is reported and skipped instead of guessed at.
 */

import { readFile } from "node:fs/promises";

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith("--"));
const apply = args.includes("--apply");
const force = args.includes("--force");

const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/$/, "");
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

function stop(message) {
  console.error(message);
  process.exit(1);
}

if (!file) stop("usage: node scripts/tracker-set-sent-to.mjs addresses.json [--apply] [--force]");
if (!url || !key) stop("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");

const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

async function rest(path, init = {}) {
  const response = await fetch(`${url}/rest/v1/${path}`, { headers, ...init });
  if (!response.ok) stop(`${path} failed: ${response.status} ${await response.text()}`);
  return response.status === 204 ? null : response.json();
}

const wanted = JSON.parse(await readFile(file, "utf8"));
if (!Array.isArray(wanted)) stop("The file must be a JSON array.");

// The tracker has exactly one owner, same as the ingest endpoint.
const users = await rest("applications?select=user_id&limit=1");
const owner = users[0]?.user_id;
if (!owner) stop("No application rows found, so there is no owner to write for.");

const rows = await rest(
  `applications?select=id,company,company_domain,role,sent_to&user_id=eq.${owner}`,
);

const changes = [];
const problems = [];

const same = (left, right) => String(left ?? "").trim().toLowerCase() === String(right ?? "").trim().toLowerCase();

for (const item of wanted) {
  const label = String(item.company_domain ?? item.company ?? item.id ?? "(no key)").trim();
  const address = String(item.sent_to ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    problems.push(`${label}: missing a real address`);
    continue;
  }

  // A domain identifies the company across a role change, which is what most of
  // these rows need; a name is the fallback for a company with no domain.
  let matches = item.id
    ? rows.filter((row) => row.id === item.id)
    : item.company_domain
      ? rows.filter((row) => same(row.company_domain, item.company_domain))
      : rows.filter((row) => same(row.company, item.company));
  const role = String(item.role ?? "").trim().toLowerCase();
  const narrowed = role ? matches.filter((row) => same(row.role, item.role)) : matches;

  if (narrowed.length === 0) {
    problems.push(`${label}: no row matches${role ? ` with role "${item.role}"` : ""}`);
    continue;
  }
  if (narrowed.length > 1) {
    problems.push(`${label}: ${narrowed.length} rows, add "role" to pick one`);
    continue;
  }

  const row = narrowed[0];
  if (row.sent_to === address) continue;
  if (row.sent_to && !force) {
    problems.push(`${company}: already has ${row.sent_to}, pass --force to replace it`);
    continue;
  }
  changes.push({ id: row.id, company: row.company, from: row.sent_to, to: address });
}

for (const change of changes) {
  console.log(`${apply ? "set" : "would set"} ${change.company}: ${change.from ?? "(empty)"} -> ${change.to}`);
}
for (const problem of problems) console.log(`skipped ${problem}`);
console.log(`${changes.length} to write, ${problems.length} skipped${apply ? "" : " (dry run, pass --apply)"}`);

if (!apply) process.exit(problems.length > 0 ? 1 : 0);

for (const change of changes) {
  await rest(`applications?id=eq.${change.id}`, {
    method: "PATCH",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify({ sent_to: change.to, updated_at: new Date().toISOString() }),
  });
}
console.log(`wrote ${changes.length}`);
