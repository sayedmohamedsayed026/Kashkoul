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
 *
 * The hard part is not the shape, it is the density. A model asked for "a body"
 * happily writes one line per heading, and the page then reads as a table of
 * contents with nothing under it. So the prompt states the minimums as
 * requirements, and a draft that comes back thin is not accepted: it is asked
 * for again, with the reason.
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

export type DraftStats = {
  lessons: number;
  topics: number;
  subtopics: number;
  /** Average words in a topic's body: the number that decides "thin". */
  topicWords: number;
  lessonWords: number;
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

قواعد العمق — دي أهم حاجة:
- ممنوع عنوان من غير شرح. كل فصل وكل موضوع لازم يكون فيه body مكتوب.
- body لكل موضوع: من ٢ لـ ٤ جمل، فيهم التفاصيل الحقيقية من الفيديو: الأوامر، الأرقام، أسماء الأدوات، الأمثلة، والأخطاء اللي حصلت. جملة واحدة قصيرة معناها إن المدخلة فاشلة.
- points: استخدمها لما الفيديو يعدّد حاجات (أوامر، خطوات، أسباب، أخطاء). من ٢ لـ ٥ نقاط، كل نقطة فكرة واحدة قصيرة.
- subtopics: لو الموضوع فيه أكتر من فكرة فرعية، قسّمه لفرعيات، وكل فرعي ليه body من ٢ لـ ٣ جمل.
- من ٨ لـ ١٤ فصل للفيديو اللي فوق الساعة، وكل فصل من ٣ لـ ٦ مواضيع — أقل من ٣ مواضيع في الفصل معناها إنك اختصرت. الفيديو القصير أقل.
- الفيديو الطويل (ساعة أو أكتر) لازم يطلع منه مواضيع فرعية في الفصول اللي فيها تفاصيل أو خطوات كتير.
- المصطلحات إنجليزي زي ما هي في الفيديو، وشرحها بالمصري (من ٦ لـ ١٢ مصطلح).
- الـ tags إنجليزي صغير (security, database, devops) ومن ٣ لـ ٦.

رجّع JSON بس، من غير أي كلام قبله أو بعده ومن غير code fence، بالشكل ده بالظبط:
{
  "slug": "latin-kebab-case-max-60",
  "title": "عنوان عربي واضح",
  "summary": "سطرين أو تلاتة: الفيديو بيعمل إيه، قد إيه طوله، والملخص متقسّم كام فصل.",
  "points": ["أهم ٥ أو ٦ أفكار في الفيديو"],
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
          "body": "شرح الدرس في تلات جمل، بالتفاصيل اللي في الفيديو.",
          "points": ["نقطة", "نقطة"],
          "subtopics": [{"title": "فرعي", "body": "شرح قصير، جملتين."}]
        }
      ]
    }
  ]
}`;

/** One topic, at the depth every topic is expected to reach. */
const STYLE_SAMPLE = `مثال على العمق المطلوب (من مدخلة موجودة، متنسخش محتواها):
{"lessons":[{"title":"الفصل 2: المشكلة اللي RAG بيحلها (4:10 - 12:30)","body":"الفصل ده بيبني الحجة: الموديل مش ضعيف، هو بس معندوش داتا المشروع. الفيديو بيستخدم مثال شات بوت الموظفين، وبيوضح الفرق بين إن الموديل يعرف العام وإنه يعرف الشركة.","points":["الموديل بجاوب من اللي اتدرب عليه، مش من داتاك.","أي رقم مش في الـ prompt هو تخمين، حتى لو طلع صح."],"topics":[{"title":"الدرس 2.1: مثال الأيام","body":"واحد سأل الشات بوت كام يوم إجازة في السنة، فرد بـ ٢١ يوم حسب قانون العمل المصري. الشركة ممكن تدّي ٢٠ أو ٣٠. الرقم غلط مش لأن الموديل ضعيف، لكن لأن مفيش عنده داتا الشركة.","points":[],"subtopics":[]}]}]}`;

/** Said only when the first answer came back with headings and nothing under them. */
const DEPTH_NOTE = `\n\nملاحظة على المحاولة اللي فاتت: الفصول طلعت عناوين من غير شرح كفاية، أو عدد المواضيع قليل. المطلوب body حقيقي لكل موضوع من ٢ لـ ٤ جمل فيه التفاصيل اللي في الفيديو، و٣ مواضيع على الأقل في كل فصل، ومواضيع فرعية في الفصول اللي فيها خطوات.`;

/**
 * How much transcript one request may carry, and how many tokens it may answer
 * with. The first rung carries the whole video when it fits; the later ones cut
 * the transcript and add the depth note, for a model that answered too thin or
 * ran out of room.
 */
const LADDER = [
  { chars: 45000, maxTokens: 8000, deep: false },
  { chars: 26000, maxTokens: 8000, deep: true },
  { chars: 15000, maxTokens: 6000, deep: true },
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

export function measure(lessons: DraftNode[]): DraftStats {
  let topics = 0;
  let subtopics = 0;
  let topicWords = 0;
  let lessonWords = 0;
  for (const lesson of lessons) {
    lessonWords += lesson.body.split(/\s+/).filter(Boolean).length;
    for (const topic of lesson.topics ?? []) {
      topics += 1;
      topicWords += topic.body.split(/\s+/).filter(Boolean).length;
      subtopics += (topic.subtopics ?? []).length;
    }
  }
  return {
    lessons: lessons.length,
    topics,
    subtopics,
    topicWords: topics > 0 ? topicWords / topics : 0,
    lessonWords: lessons.length > 0 ? lessonWords / lessons.length : 0,
  };
}

/**
 * Thin is not a matter of taste: a body under about a dozen words is a label,
 * not an explanation, and a page of labels is what he complained about.
 */
function tooThin(stats: DraftStats, minutes: number | null): boolean {
  if (stats.lessons < 3) return true;
  if (stats.topics === 0) return true;
  if (stats.topicWords < 12) return true;
  if (stats.lessonWords < 10) return true;
  // A course-length video cut into three chapters is a sketch, not a summary,
  // and so is a chapter with one topic under it.
  if ((minutes ?? 0) >= 20 && stats.lessons < 6) return true;
  if ((minutes ?? 0) >= 20 && stats.topics < stats.lessons * 2) return true;
  // An hour-long course has steps inside steps; without any subtopic the page
  // flattens the parts that actually needed splitting.
  if ((minutes ?? 0) >= 60 && stats.subtopics < 3) return true;
  return false;
}

function buildMessages(
  meta: VideoMeta,
  transcript: Transcript,
  duration: number | null,
  chars: number,
  deep: boolean,
): Message[] {
  const facts = [
    `عنوان الفيديو: ${meta.title || "(مش معروف)"}`,
    `القناة: ${meta.channel || "(مش معروفة)"}`,
    `المدة: ${duration ? clock(duration) : "(مش معروفة)"}`,
    `لغة الترجمة: ${transcript.lang || "غير معروفة"}${transcript.auto ? " (ترجمة آلية)" : ""}`,
  ].join("\n");

  return [
    { role: "system", content: `${RULES}${deep ? DEPTH_NOTE : ""}\n\n${STYLE_SAMPLE}` },
    {
      role: "user",
      content: `${facts}\n\nترجمة الفيديو (كل سطر بيبدأ بتوقيته):\n\n${fitTranscript(transcript.blocks, chars)}`,
    },
  ];
}

/**
 * One call, with a smaller retry when the answer comes back cut off or thin.
 *
 * A truncated object is worse than a shorter one, and a page of headings is
 * worse than a smaller page with real explanations. Both are what the retry is
 * for: less transcript, the same demand for depth.
 */
export async function summarizeVideo(
  meta: VideoMeta,
  transcript: Transcript,
): Promise<VideoDraft> {
  const duration = meta.durationSeconds ?? transcript.durationSeconds;
  const minutes = duration ? Math.round(duration / 60) : null;
  let lastError = "";

  for (const step of LADDER) {
    let raw: string;
    try {
      raw = await complete(
        buildMessages(meta, transcript, duration, step.chars, step.deep),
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
    if (tooThin(stats, minutes)) {
      lastError = `answer was too thin (${stats.topics} topics, ${stats.topicWords.toFixed(1)} words each)`;
      console.warn("from-video: thin draft", lastError);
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
      lessons: lessons as InLesson[],
    };
  }

  throw new SummaryError(lastError || "the model did not return a usable entry");
}
