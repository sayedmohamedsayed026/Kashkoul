import { promises as fs } from "node:fs";
import path from "node:path";

export type Solution = {
  slug: string;
  title: string;
  date: string;
  tags: string[];
  problem: string;
  searchTitle: string;
  source: string | null;
  error: string;
  cause: string;
  fix: string;
};

export type SolutionFull = Solution & { fixCode: string };

const DIR = path.join(process.cwd(), "content", "solutions");

/** Frontmatter is flat `key: value` lines; the body is `## error|cause|fix` sections. */
function parse(slug: string, raw: string): SolutionFull | null {
  const match = raw.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return null;

  const meta: Record<string, string> = {};
  for (const line of (match[1] ?? "").split("\n")) {
    const at = line.indexOf(":");
    if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  if (!meta.title || !meta.date) return null;

  const sections: Record<string, string> = {};
  let current = "";
  for (const line of (match[2] ?? "").split("\n")) {
    const head = line.match(/^##\s+(\w+)\s*$/);
    if (head) {
      current = (head[1] ?? "").toLowerCase();
      sections[current] = "";
    } else if (current) {
      sections[current] += `${line}\n`;
    }
  }

  // The error and any code block in the fix keep their exact text, no trimming of inner lines.
  const fence = (text: string) => {
    const m = text.match(/```[^\n]*\n([\s\S]*?)\n```/);
    return m?.[1] ?? "";
  };
  const withoutFence = (text: string) => text.replace(/```[^\n]*\n[\s\S]*?\n```/g, "").trim();

  const fixText = sections.fix ?? "";
  return {
    slug,
    title: meta.title,
    date: meta.date,
    tags: (meta.tags ?? "").split(",").map((t) => t.trim()).filter(Boolean),
    problem: meta.problem ?? "",
    searchTitle: meta.searchTitle || meta.title,
    source: meta.source || null,
    error: fence(sections.error ?? "") || (sections.error ?? "").trim(),
    cause: (sections.cause ?? "").trim(),
    fix: withoutFence(fixText),
    fixCode: fence(fixText),
  };
}

export async function listSolutions(): Promise<SolutionFull[]> {
  let files: string[] = [];
  try {
    files = await fs.readdir(DIR);
  } catch {
    return [];
  }
  const items: SolutionFull[] = [];
  for (const file of files.filter((f) => f.endsWith(".md"))) {
    const raw = await fs.readFile(path.join(DIR, file), "utf8");
    const item = parse(file.replace(/\.md$/, ""), raw);
    if (item) items.push(item);
  }
  return items.sort((a, b) => b.date.localeCompare(a.date));
}

export async function getSolution(slug: string): Promise<SolutionFull | null> {
  if (!/^[\w-]+$/.test(slug)) return null;
  return (await listSolutions()).find((s) => s.slug === slug) ?? null;
}
