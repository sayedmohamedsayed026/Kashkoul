import { complete, type Message } from "./ask/model";
import type { InLesson } from "./entries-write";
import {
  clamp,
  extractJson,
  latinSlug,
  list,
  measure,
  nodes,
  SummaryError,
  type DraftNode,
  type DraftStats,
} from "./video-summary";

/**
 * Turning a document into one entry.
 *
 * Same shape, same voice as the video page — the only difference is where the
 * words came from. A written source has headings, not timecodes, so chapters
 * are named without them.
 *
 * The work is done one region at a time, because a book is far more text than
 * one request can carry. Each region is read on its own and comes back as the
 * chapters that region contains; the last call writes the entry's own title,
 * summary, points, terms and tags from the whole set of chapters. That is what
 * lets a seventeen-chapter book come out as seventeen chapters instead of the
 * first four.
 */

export type SourceKind = "article" | "pdf" | "notes";

export type HeadDraft = {
  slug: string;
  title: string;
  summary: string;
  points: string[];
  terms: { term: string; meaning: string }[];
  tags: string[];
  takeaway: string;
  sourceType: string;
};

export type RegionDraft = { lessons: DraftNode[]; stats: DraftStats };

/**
 * The rules every text entry is written by.
 *
 * The language rule is his: a concept keeps the name the source gave it. The
 * depth rules are the ones the page needs to not read as a table of contents.
 */
const RULES = `انت بتكتب مدخلة واحدة في "كشكول"، دفتر تعلّم بالمصري. مصدرك الوحيد هو النص اللي تحت.

قواعد اللغة — دي مهمة:
- الشرح كله بالمصري، مباشر وواضح، زي حد بيشرح لصاحبه.
- أسماء المفاهيم والمصطلحات التقنية وعناوين الكتب والمنتجات تفضل إنجليزي زي ما هي في المصدر بالحرف. Clean Code تفضل Clean Code، وممنوع تكتب ترجمتها العربية بدلها في العنوان ولا في الشرح. لو المصدر حط الترجمة بين قوسين، حطها زي ما هو.
- أسماء الأدوات والأوامر والملفات والأكواد زي ما هي.

قواعد التغطية:
- الفصول من عناوين المصدر نفسه، وبنفس ترتيبه.
- كل جزء من النص بيتقرا لوحده، وبتطلع منه الفصول اللي فيه: من فصل لـ ٦ فصول للجزء الواحد حسب حجمه. ممنوع تقف عند عدد فصول ثابت، وممنوع تختصر كتاب كامل في أربع فصول.
- لو الجزء ده بيتكلم عن موضوع واحد بس، فصل واحد كفاية.

قواعد العمق — دي أهم حاجة:
- ممنوع عنوان من غير شرح. كل فصل وكل موضوع لازم يكون فيه body مكتوب.
- body لكل موضوع: من ٣ لـ ٦ جمل، يعني من ٤٠ لـ ٩٠ كلمة، فيهم التفاصيل الحقيقية اللي في النص: أسماء الأدوات، الأرقام، الأمثلة، والقواعد اللي بيقولها.
- points: من ٢ لـ ٤ نقاط لكل موضوع لما النص بيعدّد حاجات (قواعد، خطوات، أسباب، أخطاء).
- subtopics: لو الموضوع فيه أكتر من فكرة فرعية، قسّمه، وكل فرعي ليه body من ٢ لـ ٣ جمل.
- ممنوع أي توقيتات (0:00 مثلاً): المصدر ده مكتوب مش فيديو.
- من غير أرقام في عناوين الفصول والمواضيع، الصفحة بتحطها لوحدها.

رجّع JSON بس، من غير أي كلام قبله أو بعده ومن غير code fence، بالشكل ده بالظبط:
{
  "lessons": [
    {
      "title": "عنوان الفصل زي ما هو في المصدر",
      "body": "شرح الفصل في ٣ لـ ٥ جمل.",
      "points": ["نقطة قصيرة"],
      "topics": [
        {
          "title": "عنوان الموضوع",
          "body": "شرح الموضوع في ٣ لـ ٦ جمل بالتفاصيل اللي في النص.",
          "points": ["نقطة", "نقطة"],
          "subtopics": [{"title": "فرعي", "body": "شرح قصير، جملتين."}]
        }
      ]
    }
  ]
}`;

const NOTES_NOTE = `

المصدر ده نوتس كتبها صاحب الدفتر بنفسه. القاعدة الأولى: احترم كلامه.
- استخدم جمله وأسلوبه زي ما هو في الـ body، ونظّمه بس: عناوين، وتقسيم، وترتيب.
- ممنوع تعيد صياغة فكرة كتبها، وممنوع تضيف شرح من عندك.`;

/** Said only when a region came back as headings with nothing under them. */
const DEEP_NOTE = `

ملاحظة على المحاولة اللي فاتت: الفصول طلعت عناوين من غير شرح كفاية. المطلوب body حقيقي لكل موضوع من ٣ لـ ٦ جمل (٤٠ لـ ٩٠ كلمة) فيه تفاصيل النص، و٢ مواضيع على الأقل في كل فصل، ونقطتين على الأقل لكل موضوع فيه تفاصيل.`;

const HEAD_RULES = `انت بتكتب مدخلة واحدة في "كشكول"، دفتر تعلّم بالمصري، من كتاب أو مقال. تحت عندك فصول المدخلة اللي اتكتبت من المصدر كله، وكل فصل فيه عنوانه وأول سطر من شرحه.

قواعد اللغة:
- العنوان والملخص والنقاط بالمصري، لكن أسماء المفاهيم والمصطلحات وعناوين الكتب والمنتجات تفضل إنجليزي زي ما هي. Clean Code تفضل Clean Code في العنوان وفي الشرح، وممنوع تكتب "كود نظيف" بدلها.
- المصطلحات (terms) إنجليزي زي ما هي في المصدر، وشرحها بالمصري في سطر.
- الـ tags إنجليزي صغير (clean-code, testing, refactoring) ومن ٤ لـ ٨.

قواعد المحتوى:
- العنوان: عنوان المدخلة. اسم المصدر بالإنجليزي زي ما هو، مرة واحدة بس في العنوان، وبعده وصف قصير بالمصري. ممنوع تكرار اسم المصدر مرتين في نفس العنوان. مثال صح: "Clean Code: قواعد كتابة كود بيتقرا". مثال غلط: "Clean Code: ملخص كتاب Clean Code".
- الملخص: من ٣ لـ ٥ أسطر: المصدر بيتكلم عن إيه، وبيتقسّم إزاي، والمحاور الكبيرة اللي فيه كلها.
- points: من ٦ لـ ١٠ أفكار أساسية من المصدر كله، مش من فصل واحد.
- terms: من ٨ لـ ١٦ مصطلح من المصدر.
- takeaway: اللي هيفتكره بعد شهر، جملة أو جملتين.
- source_type: نوع المصدر: book للكتاب، course للكورس، article للمقال.
- slug: لاتيني بحروف صغيرة وبينهم شرطات، من غير عربي.

رجّع JSON بس، من غير أي كلام قبله أو بعده ومن غير code fence، بالشكل ده بالظبط:
{
  "slug": "latin-kebab-case-max-60",
  "title": "عنوان المدخلة",
  "summary": "الملخص",
  "points": ["فكرة"],
  "terms": [{"term": "Term", "meaning": "معناه في سطر"}],
  "tags": ["tag"],
  "takeaway": "الجملة اللي هيفتكرها",
  "source_type": "book"
}`;

/** A region's chapters, or the reason it could not be read. */
export async function summarizeRegion(input: {
  kind: SourceKind;
  title: string;
  text: string;
  index: number;
  total: number;
  /** The source's own chapter names for this part, when it names them. */
  chapters?: string[];
}): Promise<RegionDraft> {
  const label = input.kind === "notes" ? "نوتس كتبها صاحب الدفتر" : input.kind === "pdf" ? "ملف PDF" : "مقال";
  const facts = [`نوع المصدر: ${label}`];
  if (input.title) facts.push(`عنوان المصدر: ${input.title}`);
  if (input.total > 1) {
    facts.push(`ده الجزء ${input.index + 1} من ${input.total} من المصدر، فاكتب فصول الجزء ده بس.`);
  }
  if (input.chapters && input.chapters.length > 0) {
    facts.push(
      [
        `الفصول اللي في الجزء ده من المصدر نفسه، بالاسم والترتيب: ${input.chapters.join(" · ")}`,
        "- استخدم الأسماء دي هي عناوين الفصول زي ما هي، بنفس الترتيب، ومن غير تغيير في الصياغة.",
        "- ممنوع تعمل فصول جديدة مش في القائمة دي، وممنوع تقسم الفصل الواحد لأكتر من فصل: التفاصيل تحت الفصل تبقى مواضيع جواه.",
      ].join("\n"),
    );
  }

  let lastError = "";
  for (const deep of [false, true]) {
    const messages: Message[] = [
      { role: "system", content: `${RULES}${input.kind === "notes" ? NOTES_NOTE : ""}${deep ? DEEP_NOTE : ""}` },
      { role: "user", content: `${facts.join("\n")}\n\nالنص:\n\n${input.text}` },
    ];

    let raw: string;
    try {
      raw = await complete(messages, 3500);
    } catch (error) {
      lastError = error instanceof Error ? error.message : "model failed";
      continue;
    }

    const parsed = extractJson(raw);
    if (!parsed) {
      lastError = "answer was not JSON";
      continue;
    }

    const lessons = nodes(parsed.lessons, 0).map((lesson) => ({
      ...lesson,
      topics: (lesson.topics ?? []).map((topic) => ({ ...topic, subtopics: topic.subtopics ?? [] })),
    }));
    if (lessons.length === 0) {
      lastError = "answer had no chapters";
      continue;
    }

    const stats = measure(lessons);
    // Thin is not a matter of taste: a body of one line is a label, and a page
    // of labels is exactly what he complained about.
    const thin = stats.topics === 0 || stats.topicWords < 20 || stats.topics < Math.min(2, stats.lessons);
    if (thin && !deep) {
      lastError = `answer was too thin (${stats.topics} topics, ${stats.topicWords.toFixed(1)} words each)`;
      console.warn(`from-source: region ${input.index} thin, asking again`, lastError);
      continue;
    }
    if (thin) console.warn(`from-source: region ${input.index} still thin`, lastError);

    return { lessons: lessons as InLesson[], stats };
  }

  throw new SummaryError(lastError || "the model did not return a usable chapter list");
}

/** The entry's own title, summary and terms, from the chapters it ended up with. */
export async function summarizeHead(input: {
  kind: SourceKind;
  title: string;
  pages: number;
  lessons: DraftNode[];
  excerpt: string;
}): Promise<HeadDraft> {
  const outline = input.lessons
    .map((lesson, i) => {
      const gist = lesson.body.replace(/\s+/g, " ").slice(0, 220);
      return `${i + 1}. ${lesson.title} — ${gist}`;
    })
    .join("\n");

  const facts = [
    `نوع المصدر: ${input.kind === "pdf" ? "ملف PDF" : input.kind === "article" ? "مقال" : "نوتس"}`,
    input.title ? `عنوان المصدر زي ما هو في الملف: ${input.title}` : "",
    input.pages > 0 ? `عدد صفحات المصدر: ${input.pages}` : "",
    `عدد الفصول اللي طلعت من المصدر: ${input.lessons.length}`,
  ]
    .filter(Boolean)
    .join("\n");

  const messages: Message[] = [
    { role: "system", content: HEAD_RULES },
    {
      role: "user",
      content: `${facts}\n\nفصول المدخلة:\n${outline}\n\nأول النص من المصدر:\n\n${input.excerpt.slice(0, 4000)}`,
    },
  ];

  let lastError = "";
  for (const deep of [false, true]) {
    let raw: string;
    try {
      raw = await complete(messages, 1600);
    } catch (error) {
      lastError = error instanceof Error ? error.message : "model failed";
      continue;
    }

    const parsed = extractJson(raw);
    if (!parsed) {
      lastError = "answer was not JSON";
      continue;
    }

    const title = clamp(parsed.title, 300);
    const summary = clamp(parsed.summary, 4000);
    const takeaway = clamp(parsed.takeaway, 4000);
    if (!title || !summary || !takeaway) {
      lastError = "answer was missing a title, summary or takeaway";
      if (deep) continue;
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
      slug: latinSlug(parsed.slug, "entry"),
      title,
      summary,
      points: list(parsed.points, 10, 400),
      terms,
      tags: list(parsed.tags, 8, 40).map((tag) => tag.toLowerCase()),
      takeaway,
      sourceType: typeof parsed.source_type === "string" ? parsed.source_type : "",
    };
  }

  throw new SummaryError(lastError || "the model did not return a usable entry header");
}
