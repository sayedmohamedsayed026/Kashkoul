import { fold } from "@/lib/search";
import type { Entry } from "@/lib/types";

/**
 * Retrieval without vectors: the question is folded (alefs, ya, ta-marbuta,
 * harakat), split into content words, and each entry is scored on where those
 * words land. Cheap, explainable, and good enough while the corpus is a few
 * hundred notes. When it outgrows this, move the same scoring into Postgres
 * full-text with a GIN index; the shape of Hit does not change.
 */

/** Words that carry no retrieval signal in an Egyptian-Arabic question. */
const STOPWORDS = new Set([
  "من", "في", "على", "عن", "الى", "الي", "ايه", "هو", "هي", "هما", "ده", "دي",
  "دا", "دول", "ليه", "ليش", "ازاي", "ازاى", "كيف", "ممكن", "عايز", "عايزه",
  "عايزة", "اشرح", "اشرحلي", "شرح", "يعني", "بين", "مع", "كان", "كانت", "لو",
  "ولا", "او", "ثم", "قد", "ما", "لا", "مش", "اللي", "اللى", "ان", "اكون",
  "يكون", "فيه", "فيها", "عندي", "عند", "حاجة", "كده", "كدا", "بتاع", "الفرق",
  "فرق", "امتى", "امتي", "كل", "بعد", "قبل", "اكتر", "ازاى", "بقى", "بقي",
  "واحد", "حاجات", "دلوقتي", "النهارده", "غير", "اعمل", "أعمل",
  "بعمل", "بتعمل", "عاوز", "محتاج", "دايما", "عشان",
]);

export function queryTerms(question: string): string[] {
  const words = fold(question)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

  const terms: string[] = [];
  for (const word of words) {
    if (word.length < 2 || STOPWORDS.has(word) || terms.includes(word)) continue;
    terms.push(word);
  }
  return terms.slice(0, 12);
}

/** How much a single term says about an entry, by where it appears. */
function termScore(entry: Entry, term: string): number {
  const has = (text: string) => fold(text).includes(term);
  let score = 0;
  if (has(entry.title)) score += 3;
  if (entry.tags.some(has)) score += 2.5;
  if (entry.terms.some((item) => has(item.term))) score += 3;
  if (entry.terms.some((item) => has(item.meaning))) score += 1.2;
  if (has(entry.summary)) score += 1.5;
  if (entry.points.some(has)) score += 1;
  if (has(entry.takeaway)) score += 1;
  return score;
}

export type Hit = {
  entry: Entry;
  score: number;
  /** Share of the question's content words this entry actually contains. */
  coverage: number;
  matched: string[];
};

export type Retrieval = {
  terms: string[];
  hits: Hit[];
  /** True when the notes cover the question well enough to answer from them. */
  covered: boolean;
};

export const MIN_COVERAGE = 0.4;
export const MIN_SCORE = 3;

export function retrieve(entries: Entry[], question: string, limit = 5): Retrieval {
  const terms = queryTerms(question);
  if (terms.length === 0) return { terms, hits: [], covered: false };

  const hits: Hit[] = entries
    .map((entry) => {
      let score = 0;
      const matched: string[] = [];
      for (const term of terms) {
        const value = termScore(entry, term);
        if (value > 0) {
          score += value;
          matched.push(term);
        }
      }
      return { entry, score, coverage: matched.length / terms.length, matched };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.coverage - a.coverage || b.score - a.score)
    .slice(0, limit);

  const best = hits[0];
  const covered = Boolean(best && best.coverage >= MIN_COVERAGE && best.score >= MIN_SCORE);
  return { terms, hits, covered };
}

/** The numbered context the model is allowed to answer from. */
export function asPromptContext(hits: Hit[]): string {
  return hits
    .map((hit, index) => {
      const entry = hit.entry;
      const points = entry.points.map((point) => `- ${point}`).join("\n");
      const terms = entry.terms.map((item) => `${item.term} = ${item.meaning}`).join("\n");
      return [
        `[${index + 1}] ${entry.title}`,
        `الملخص: ${entry.summary}`,
        points ? `النقاط:\n${points}` : "",
        terms ? `المصطلحات:\n${terms}` : "",
        `الخلاصة: ${entry.takeaway}`,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}
