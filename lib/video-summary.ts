import { complete, type Message } from "@/lib/ask/model";
import { clock, type Transcript, type VideoMeta } from "@/lib/youtube";
import type { InLesson } from "@/lib/entries-write";

/**
 * Turning a transcript into one entry.
 *
 * The shape here is the one the notebook already has: a title, a summary, the
 * few points that matter, the terms worth keeping, tags, one takeaway line, and
 * the video's own structure as lessons and topics. The voice is the notebook's
 * voice: Egyptian Arabic, one idea per sentence, no filler.
 */

export type VideoDraft = {
  slug: string;
  title: string;
  summary: string;
  points: string[];
  terms: { term: string; meaning: string }[];
  tags: string[];
  takeaway: string;
  lessons: InLesson[];
};

export class SummaryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SummaryError";
  }
}

const RULES = `انت بتكتب مدخلة واحدة في "كشكول"، دفتر تعلّم بالمصري. مصدرك الوحيد هو ترجمة الفيديو اللي تحت.

قواعد الكتابة:
- بالمصري، مباشر وواضح، زي حد بيشرح لصاحبه. مش فصحى متكلفة ومش كلام تسويقي.
- ممنوع تخترع أي معلومة مش في الترجمة. لو حاجة مش واضحة، سيبها.
- رتّب المحتوى بنفس ترتيب الفيديو. استخدم التوقيتات اللي بين قوسين في الترجمة في عنوان كل فصل.
- كل نقطة فكرة واحدة، قصيرة، تنفع تتقرا لوحدها.
- المصطلحات إنجليزي زي ما هي في الفيديو، وشرحها بالمصري.
- الـ tags إنجليزي صغير (security, database, devops).

رجّع JSON بس، من غير أي كلام قبله أو بعده ومن غير code fence، بالشكل ده بالظبط:
{
  "slug": "latin-kebab-case-max-60",
  "title": "عنوان عربي واضح",
  "summary": "سطرين أو تلاتة: الفيديو بيعمل إيه، قد إيه طوله، والملخص متقسّم كام فصل.",
  "points": ["أهم ٤ لـ ٦ أفكار في الفيديو"],
  "terms": [{"term": "المصطلح", "meaning": "معناه في سطر"}],
  "tags": ["tag"],
  "takeaway": "اللي هيفتكره بعد شهر: جملة أو جملتين",
  "lessons": [
    {
      "title": "الفصل 1: عنوان الفصل (0:00 - 11:58)",
      "body": "الفقرة اللي بتشرح الفصل ده في سطرين تلاتة.",
      "points": ["نقطة قصيرة"],
      "topics": [
        {
          "title": "الدرس 1.1: عنوان",
          "body": "شرح الدرس في سطرين تلاتة.",
          "points": [],
          "subtopics": [{"title": "فرعي", "body": "شرح قصير"}]
        }
      ]
    }
  ]
}

حدود مهمة:
- من ٦ لـ ١٤ فصل في lessons، حسب طول الفيديو ومحتواه. الفيديو القصير فصوله أقل.
- كل فصل فيه من ٢ لـ ٦ مواضيع (topics).
- الـ subtopics اختيارية: استخدمها بس لما الموضوع فيه أجزاء فعلًا. سيبها [] لو مش محتاجة.
- body جملتين تلاتة كفاية، مش مقال.
- العناوين عربي، والـ slug إنجليزي صغير بشرطات.`;

/** One entry's worth of voice, so the model copies the register and not just the rules. */
const STYLE_SAMPLE = `مثال على النبرة والشكل المطلوب (من مدخلة موجودة، متنسخش محتواها):
{"title":"الفرق بين Authentication و Authorization","summary":"Authentication بتتحقق مين انت، وAuthorization بتحدد مسموح لك بإيه، والخلط بينهم بيسيب ثغرات.","points":["Authentication بيجاوب: مين انت. Authorization بيجاوب: مسموح لك بإيه.","فشل تسجيل الدخول لوحده مش بيقول نوع الهجوم. اللي بيقولك هو التوزيع."],"terms":[{"term":"Authorization","meaning":"تحديد الصلاحيات بعد ما نعرف انت مين."}],"tags":["security"],"takeaway":"قبل ما تسأل مين عملها، اسأل مسموح له بإيه.","lessons":[{"title":"الفصل 1: الفرق (0:00 - 4:10)","body":"الاتنين بيتقالوا وكأنهم حاجة واحدة، وده أصل أغلب الثغرات.","points":[],"topics":[{"title":"الدرس 1.1: التعريف","body":"Authentication هو التحقق من الهوية، والـ Authorization بيحدد الصلاحيات بعد كده.","points":[],"subtopics":[]}]}]}`;

/** How much transcript one request may carry, and how many tokens it may answer with. */
const LADDER = [
  { chars: 26000, maxTokens: 7000 },
  { chars: 14000, maxTokens: 5000 },
];

/**
 * Cut a transcript down to a budget without losing the arc of the video.
 *
 * Taking the first N characters would summarise the first hour of a three-hour
 * course and call it the whole thing. Taking every nth block keeps the whole
 * timeline and loses detail evenly instead.
 */
function fitTranscript(blocks: string, chars: number): string {
  if (blocks.length <= chars) return blocks;
  const lines = blocks.split("\n");
  const keep = Math.max(1, Math.floor((chars / blocks.length) * lines.length));
  const step = lines.length / keep;
  const picked: string[] = [];
  for (let i = 0; i < keep; i += 1) {
    const line = lines[Math.floor(i * step)];
    if (line) picked.push(line);
  }
  return picked.join("\n");
}

function clamp(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function list(value: unknown, limit = 40, each = 400): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim().slice(0, each))
    .slice(0, limit);
}

type DraftNode = {
  title: string;
  body: string;
  points: string[];
  topics?: DraftNode[];
  subtopics?: DraftNode[];
};

function nodes(value: unknown, depth: number): DraftNode[] {
  if (!Array.isArray(value)) return [];
  const max = depth === 0 ? 16 : 8;
  const built: DraftNode[] = [];
  for (const item of value.slice(0, max)) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const title = clamp(record.title, 300);
    if (!title) continue;
    const node: DraftNode = {
      title,
      body: clamp(record.body, 2000),
      points: list(record.points, 8, 300),
    };
    if (depth === 0) node.topics = nodes(record.topics, 1);
    if (depth === 1) node.subtopics = nodes(record.subtopics, 2);
    built.push(node);
  }
  return built;
}

function latinSlug(value: unknown, fallback: string): string {
  const raw = typeof value === "string" ? value.toLowerCase().trim() : "";
  const slug = raw
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug.length >= 3 ? slug : fallback;
}

/** The model answers in prose around the JSON often enough to be worth handling. */
function extractJson(raw: string): Record<string, unknown> | null {
  const body = raw.replace(/```json|```/g, "").trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(body.slice(start, end + 1)) as unknown;
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function buildMessages(
  meta: VideoMeta,
  transcript: Transcript,
  duration: number | null,
  chars: number,
): Message[] {
  const facts = [
    `عنوان الفيديو: ${meta.title || "(مش معروف)"}`,
    `القناة: ${meta.channel || "(مش معروفة)"}`,
    `المدة: ${duration ? clock(duration) : "(مش معروفة)"}`,
    `لغة الترجمة: ${transcript.lang || "غير معروفة"}${transcript.auto ? " (ترجمة آلية)" : ""}`,
  ].join("\n");

  return [
    { role: "system", content: `${RULES}\n\n${STYLE_SAMPLE}` },
    {
      role: "user",
      content: `${facts}\n\nترجمة الفيديو (كل سطر بيبدأ بتوقيته):\n\n${fitTranscript(transcript.blocks, chars)}`,
    },
  ];
}

/**
 * One call, with a smaller retry when the answer comes back cut off.
 *
 * A long video produces a lot of JSON, and a truncated object is worse than a
 * shorter one: the second attempt carries less transcript and asks for less
 * output, which is what makes it fit.
 */
export async function summarizeVideo(
  meta: VideoMeta,
  transcript: Transcript,
): Promise<VideoDraft> {
  const duration = meta.durationSeconds ?? transcript.durationSeconds;
  let lastError = "";

  for (const step of LADDER) {
    let raw: string;
    try {
      raw = await complete(buildMessages(meta, transcript, duration, step.chars), step.maxTokens);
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
    const asLessons: InLesson[] = lessons;
    const title = clamp(parsed.title, 300);
    const summary = clamp(parsed.summary, 4000);
    const takeaway = clamp(parsed.takeaway, 4000);
    if (!title || !summary || !takeaway || lessons.length === 0) {
      lastError = "answer was missing a title, summary, takeaway or lessons";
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
      slug: latinSlug(parsed.slug, `video-${meta.id}`),
      title,
      summary,
      points: list(parsed.points, 8, 400),
      terms,
      tags: list(parsed.tags, 8, 40).map((tag) => tag.toLowerCase()),
      takeaway,
      lessons: asLessons,
    };
  }

  throw new SummaryError(lastError || "the model did not return a usable entry");
}
