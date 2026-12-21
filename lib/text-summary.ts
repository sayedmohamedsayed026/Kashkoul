import { complete, type Message } from "./ask/model";
import type { InLesson } from "./entries-write";
import {
  clamp,
  extractJson,
  fitTranscript,
  latinSlug,
  list,
  measure,
  nodes,
  SummaryError,
  type DraftStats,
} from "./video-summary";

/**
 * Turning text into one entry.
 *
 * Same shape, same voice, same depth rule as the video page — the only
 * difference is where the words came from. A text source has headings, not
 * timecodes, so chapters are named without them; notes he wrote himself keep
 * his own wording instead of being rewritten.
 */

export type SourceKind = "article" | "pdf" | "notes";

export type SourceDraft = {
  slug: string;
  title: string;
  summary: string;
  points: string[];
  terms: { term: string; meaning: string }[];
  tags: string[];
  takeaway: string;
  lessons: InLesson[];
  stats: DraftStats;
};

const RULES = `انت بتكتب مدخلة واحدة في "كشكول"، دفتر تعلّم بالمصري. مصدرك الوحيد هو النص اللي تحت.

قواعد الكتابة:
- بالمصري، مباشر وواضح، زي حد بيشرح لصاحبه. مش فصحى متكلفة ومش كلام تسويقي.
- ممنوع تخترع أي معلومة مش في النص. لو حاجة مش واضحة، سيبها.
- رتّب المحتوى بنفس ترتيب النص، والفصول من عناوين المصدر نفسه.
- ممنوع أي توقيتات (0:00 مثلاً): المصدر ده مكتوب مش فيديو.

قواعد العمق — دي أهم حاجة:
- ممنوع عنوان من غير شرح. كل فصل وكل موضوع لازم يكون فيه body مكتوب.
- body لكل موضوع: من ٢ لـ ٤ جمل، فيهم التفاصيل الحقيقية: أسماء الأدوات، الأرقام، الأمثلة، والأخطاء.
- points: استخدمها لما النص يعدّد حاجات (خطوات، أسباب، أخطاء). من ٢ لـ ٥ نقاط.
- subtopics: لو الموضوع فيه أكتر من فكرة فرعية، قسّمه، وكل فرعي ليه body من ٢ لـ ٣ جمل.
- من ٤ لـ ١٠ فصول، وكل فصل من ٢ لـ ٥ مواضيع.
- المصطلحات إنجليزي زي ما هي في النص، وشرحها بالمصري (من ٤ لـ ١٠ مصطلحات).
- الـ tags إنجليزي صغير (security, database, devops) ومن ٣ لـ ٦.

رجّع JSON بس، من غير أي كلام قبله أو بعده ومن غير code fence، بالشكل ده بالظبط:
{
  "slug": "latin-kebab-case-max-60",
  "title": "عنوان عربي واضح",
  "summary": "سطرين أو تلاتة عن المصدر وملخصه",
  "points": ["أهم ٤ أو ٦ أفكار"],
  "terms": [{"term": "المصطلح", "meaning": "معناه في سطر"}],
  "tags": ["tag"],
  "takeaway": "اللي هيفتكره بعد شهر: جملة أو جملتين",
  "lessons": [
    {
      "title": "عنوان الفصل",
      "body": "شرح الفصل في سطرين تلاتة.",
      "points": ["نقطة قصيرة"],
      "topics": [
        {
          "title": "عنوان الموضوع",
          "body": "شرح الموضوع في تلات جمل بالتفاصيل.",
          "points": ["نقطة"],
          "subtopics": [{"title": "فرعي", "body": "شرح قصير، جملتين."}]
        }
      ]
    }
  ]
}`;

const NOTES_NOTE = `

المصدر ده نوتس كتبها صاحب الدفتر بنفسه. القاعدة الأولى: احترم كلامه.
- استخدم جمله وأسلوبه زي ما هو في الـ body، ونظّمه بس: عناوين، وتقسيم، وترتيب.
- ممنوع تعيد صياغة فكرة كتبها، وممنوع تضيف شرح من عندك.
- لو النوتس فيها عناوين، خليها هي الفصول. لو مفيهاش، قسّمها على الأفكار اللي فيها.
- الـ summary والـ takeaway هما الحاجتين الوحيدتين اللي تكتبهم بأسلوبك، ومن غير أي معلومة زيادة.`;

const DEEP_NOTE = `

ملاحظة على المحاولة اللي فاتت: الفصول طلعت عناوين من غير شرح كفاية. المطلوب body حقيقي لكل موضوع من ٢ لـ ٤ جمل فيه تفاصيل النص، و٢ مواضيع على الأقل في كل فصل.`;

const LADDER = [
  { chars: 45000, maxTokens: 8000, deep: false },
  { chars: 24000, maxTokens: 8000, deep: true },
  { chars: 14000, maxTokens: 6000, deep: true },
];

function tooThinText(stats: DraftStats, minLessons: number): boolean {
  if (stats.lessons < minLessons) return true;
  if (stats.topics === 0) return true;
  if (stats.topicWords < 12) return true;
  if (stats.lessonWords < 10) return true;
  return false;
}

function buildMessages(
  kind: SourceKind,
  title: string,
  text: string,
  chars: number,
  deep: boolean,
): Message[] {
  const label = kind === "notes" ? "نوتس كتبها صاحب الدفتر" : kind === "pdf" ? "ملف PDF" : "مقال";
  const facts = [`نوع المصدر: ${label}`];
  if (title) facts.push(`عنوان المصدر: ${title}`);

  return [
    {
      role: "system",
      content: `${RULES}${kind === "notes" ? NOTES_NOTE : ""}${deep ? DEEP_NOTE : ""}`,
    },
    {
      role: "user",
      content: `${facts.join("\n")}\n\nالنص:\n\n${fitTranscript(text, chars)}`,
    },
  ];
}

export async function summarizeSource(input: {
  kind: SourceKind;
  title: string;
  text: string;
  fallbackSlug: string;
}): Promise<SourceDraft> {
  const minLessons = input.kind === "notes" ? 2 : 3;
  let lastError = "";

  for (const step of LADDER) {
    let raw: string;
    try {
      raw = await complete(
        buildMessages(input.kind, input.title, input.text, step.chars, step.deep),
        step.maxTokens,
      );
    } catch (error) {
      lastError = error instanceof Error ? error.message : "model failed";
      continue;
    }

    const parsed = extractJson(raw);
    if (!parsed) {
      lastError = "answer was not JSON";
      continue;
    }

    const lessons = nodes(parsed.lessons, 0);
    const title = clamp(parsed.title, 300);
    const summary = clamp(parsed.summary, 4000);
    const takeaway = clamp(parsed.takeaway, 4000);
    if (!title || !summary || !takeaway || lessons.length === 0) {
      lastError = "answer was missing a title, summary, takeaway or lessons";
      continue;
    }

    const stats = measure(lessons);
    if (tooThinText(stats, minLessons)) {
      lastError = `answer was too thin (${stats.topics} topics, ${stats.topicWords.toFixed(1)} words each)`;
      continue;
    }

    const terms = Array.isArray(parsed.terms)
      ? parsed.terms
          .filter(
            (item): item is { term: string; meaning: string } =>
              typeof item === "object" &&
              item !== null &&
              typeof (item as { term?: unknown }).term === "string" &&
              typeof (item as { meaning?: unknown }).meaning === "string",
          )
          .map((item) => ({ term: item.term.trim(), meaning: item.meaning.trim() }))
          .filter((item) => item.term.length > 0)
          .slice(0, 20)
      : [];

    return {
      slug: latinSlug(parsed.slug, input.fallbackSlug),
      title,
      summary,
      points: list(parsed.points, 8, 400),
      terms,
      tags: list(parsed.tags, 8, 40).map((tag) => tag.toLowerCase()),
      takeaway,
      lessons: lessons as InLesson[],
      stats,
    };
  }

  throw new SummaryError(lastError || "the model did not return a usable entry");
}
