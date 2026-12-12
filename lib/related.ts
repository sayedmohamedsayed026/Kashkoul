import type { Entry } from "@/lib/types";
import type { SolutionFull } from "@/lib/solutions";

const norm = (v: string) => v.trim().toLowerCase().replace(/[.\-_\s]/g, "");

/** A solution and an entry are related when a tag matches a tag, or a solution tag is named in the entry title. */
export function related(solution: { tags: string[] }, entry: { tags: string[]; title: string }): boolean {
  const entryTags = new Set(entry.tags.map(norm));
  const title = norm(entry.title);
  return solution.tags.some((t) => entryTags.has(norm(t)) || (norm(t).length > 2 && title.includes(norm(t))));
}

export function entriesForSolution(solution: SolutionFull, entries: Entry[], limit = 4): Entry[] {
  return entries.filter((e) => related(solution, e)).slice(0, limit);
}

export function solutionsForEntry(entry: Entry, solutions: SolutionFull[], limit = 4): SolutionFull[] {
  return solutions.filter((s) => related(s, entry)).slice(0, limit);
}
