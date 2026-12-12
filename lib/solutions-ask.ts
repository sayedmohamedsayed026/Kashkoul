import { fold } from "@/lib/search";
import type { SolutionFull } from "@/lib/solutions";

/** Keyword retrieval over solutions: same idea as lib/ask/retrieve.ts, tuned for pasted errors. */

const STOP = new Set([
  "the", "and", "for", "not", "are", "was", "with", "that", "this", "from", "run", "help",
  "error", "err", "warn", "info", "at", "in", "on", "of", "to", "is", "it", "or", "an", "a",
  "can", "cannot", "failed", "fail", "line", "file", "node", "modules", "users", "program",
  "من", "في", "على", "عن", "ده", "دي", "مش", "ايه", "ليه", "ازاي", "فيه", "اللي", "لو", "او",
]);

export function terms(input: string): string[] {
  const out: string[] = [];
  for (const word of fold(input).split(/[^\p{L}\p{N}]+/u)) {
    if (word.length < 3 || STOP.has(word) || out.includes(word)) continue;
    out.push(word);
  }
  return out.slice(0, 24);
}

export type SolutionHit = { solution: SolutionFull; score: number; coverage: number };

export const MIN_SCORE = 4;
export const MIN_COVERAGE = 0.25;

function score(solution: SolutionFull, term: string): number {
  const has = (text: string) => fold(text).includes(term);
  let s = 0;
  if (has(solution.title)) s += 3;
  if (solution.tags.some(has)) s += 2.5;
  if (has(solution.error)) s += 3;
  if (has(solution.problem)) s += 1.5;
  if (has(solution.cause)) s += 1;
  if (has(`${solution.fix} ${solution.fixCode}`)) s += 1;
  return s;
}

export function retrieveSolutions(all: SolutionFull[], question: string, limit = 4) {
  const t = terms(question);
  const hits: SolutionHit[] = all
    .map((solution) => {
      let total = 0;
      let matched = 0;
      for (const term of t) {
        const v = score(solution, term);
        if (v > 0) {
          total += v;
          matched += 1;
        }
      }
      return { solution, score: total, coverage: t.length ? matched / t.length : 0 };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  const best = hits[0];
  const covered = Boolean(best && best.score >= MIN_SCORE && best.coverage >= MIN_COVERAGE);
  return { hits, covered };
}

export function promptContext(hits: SolutionHit[]): string {
  return hits
    .map(({ solution: s }, i) =>
      [
        `[${i + 1}] ${s.title}`,
        `المشكلة: ${s.problem}`,
        `الخطأ:\n${s.error}`,
        `السبب: ${s.cause}`,
        `الحل:\n${s.fix}${s.fixCode ? `\n${s.fixCode}` : ""}`,
      ].join("\n"),
    )
    .join("\n\n");
}
