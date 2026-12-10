#!/usr/bin/env node
/**
 * Environment drift guard. Runs on `npm run check:env`, and automatically
 * before `dev` and `build`.
 *
 * Two things stop the build:
 *   1. the code reads an environment variable that .env.example does not list
 *   2. a variable lib/env.ts marks as required has no value
 *
 * Without this, a variable added to the code but not documented (or not set on
 * the host) shows up as an empty site that looks fine.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";

const ROOT = process.cwd();
const EXAMPLE = join(ROOT, ".env.example");
const SPEC = join(ROOT, "lib", "env.ts");
const SOURCE_DIRS = ["app", "lib", "components", "scripts"];
const CODE_EXT = new Set([".ts", ".tsx", ".mts", ".cts", ".mjs", ".js", ".jsx"]);
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "public", "out", "coverage", ".vercel"]);

const problems = [];
const notes = [];

function walk(dir) {
  const found = [];
  if (!existsSync(dir)) return found;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) found.push(...walk(full));
    } else if (CODE_EXT.has(extname(entry.name))) {
      found.push(full);
    }
  }
  return found;
}

function namesReadIn(file) {
  const text = readFileSync(file, "utf8");
  const names = new Set();
  for (const match of text.matchAll(/\bprocess\.env\.([A-Z][A-Z0-9_]*)/g)) names.add(match[1]);
  for (const match of text.matchAll(/\bprocess\.env\[\s*["'`]([A-Z][A-Z0-9_]*)["'`]\s*\]/g)) names.add(match[1]);
  // Reads that go through the lib/env.ts helper rather than the global directly.
  for (const match of text.matchAll(/\benvValue\(\s*["']([A-Z][A-Z0-9_]*)["']\s*\)/g)) names.add(match[1]);
  return names;
}

// 1. Every variable the code reads is documented in .env.example.
const readBy = new Map();
for (const dir of SOURCE_DIRS) {
  for (const file of walk(join(ROOT, dir))) {
    for (const name of namesReadIn(file)) {
      if (!readBy.has(name)) readBy.set(name, relative(ROOT, file));
    }
  }
}

if (!existsSync(EXAMPLE)) {
  problems.push(".env.example is missing from the repo root; it is the list of variables the app needs.");
} else {
  const documented = new Set();
  for (const match of readFileSync(EXAMPLE, "utf8").matchAll(/^\s*#?\s*([A-Z][A-Z0-9_]*)\s*=/gm)) {
    documented.add(match[1]);
  }

  for (const [name, file] of readBy) {
    if (!documented.has(name)) {
      problems.push(`${name} is read in ${file} but is not listed in .env.example.`);
    }
  }
  for (const name of documented) {
    if (!readBy.has(name)) notes.push(`${name} is listed in .env.example but nothing reads it.`);
  }
}

// 2. Required variables have values. Load the local env files the way Next does,
//    so this check agrees with what `next dev` and `next build` will see.
for (const file of [".env.local", ".env"]) {
  const path = join(ROOT, file);
  if (!existsSync(path)) continue;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    const value = match[2].replace(/^["']|["']$/g, "");
    if (!process.env[match[1]]) process.env[match[1]] = value;
  }
}

const required = [];
if (existsSync(SPEC)) {
  for (const match of readFileSync(SPEC, "utf8").matchAll(/\{\s*name:\s*"([A-Z][A-Z0-9_]*)"[^}]*required:\s*true[^}]*\}/g)) {
    required.push(match[1]);
  }
} else {
  problems.push("lib/env.ts is missing; it holds the list of required variables.");
}

const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length > 0) {
  problems.push(
    `required variables have no value: ${missing.join(", ")}. ` +
      "Local: copy .env.example to .env.local and fill them in. " +
      "Vercel: Project -> Settings -> Environment Variables (all environments), then redeploy.",
  );
}

for (const note of notes) console.log(`check:env  note  ${note}`);

if (problems.length > 0) {
  for (const problem of problems) console.error(`check:env  FAIL  ${problem}`);
  process.exit(1);
}

console.log(`check:env  ok  ${readBy.size} variables read, ${required.length} required, all documented and set.`);
