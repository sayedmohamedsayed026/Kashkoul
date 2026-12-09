// Generates supabase/seed.sql from content/seed-entries.json.
// One source of truth: the same JSON the app renders when Supabase is not
// configured yet. Run `npm run seed:sql` after editing the JSON.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const rows = JSON.parse(readFileSync(join(root, "content/seed-entries.json"), "utf8"));

/** SQL string literal: wrap in single quotes and double any apostrophe. */
const q = (value) => `'${String(value).replace(/'/g, "''")}'`;
const nullable = (value) => (value === null || value === undefined ? "null" : q(value));
const jsonb = (value) => `${q(JSON.stringify(value))}::jsonb`;
const textArray = (value) =>
  value.length === 0 ? "'{}'::text[]" : `array[${value.map(q).join(", ")}]::text[]`;

const columns = [
  "id",
  "slug",
  "title",
  "source_url",
  "source_type",
  "summary",
  "points",
  "terms",
  "code",
  "tags",
  "takeaway",
  "status",
  "published_at",
];

const values = rows.map((row) => {
  const cells = [
    q(row.id),
    q(row.slug),
    q(row.title),
    nullable(row.source_url),
    q(row.source_type),
    q(row.summary),
    jsonb(row.points),
    jsonb(row.terms),
    nullable(row.code),
    textArray(row.tags),
    q(row.takeaway),
    q(row.status),
    q(row.published_at),
  ];
  return `  (${cells.join(",\n   ")})`;
});

const sql = `-- ============================================================================
-- Kashkoul — sample entries
--
-- Generated from content/seed-entries.json by scripts/build-seed-sql.mjs.
-- Run it after 0001_init.sql, in the same SQL editor.
-- Safe to run more than once: a row is skipped if its slug already exists.
-- Delete these three entries whenever you like.
-- ============================================================================

insert into public.entries (${columns.join(", ")})
values
${values.join(",\n")}
on conflict (slug) do nothing;
`;

writeFileSync(join(root, "supabase/seed.sql"), sql);
console.log(`supabase/seed.sql written: ${rows.length} entries`);
