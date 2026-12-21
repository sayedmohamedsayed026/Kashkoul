"use client";

import { useState } from "react";

import { OwnerSignIn } from "./owner/OwnerSignIn";
import { useOwner } from "./owner/useOwner";
import { VideoIngest } from "./VideoIngest";

type Tab = "video" | "article" | "pdf" | "notes";

const TABS: { id: Tab; label: string }[] = [
  { id: "video", label: "يوتيوب" },
  { id: "article", label: "مقال" },
  { id: "pdf", label: "PDF" },
  { id: "notes", label: "نوتس" },
];

type Created = {
  kind: "created";
  source: string;
  slug: string;
  title: string;
  url: string;
  lessons: number;
  topics: number;
  subtopics: number;
  action: "created" | "updated";
};
type Exists = { kind: "exists"; slug: string; title: string; url: string };
type Refused = { kind: "error"; message?: string };
type Result = Created | Exists | Refused;

/** Four ways in, one shape out. The video tab is the page that already existed. */
export function SourceIngest() {
  const [tab, setTab] = useState<Tab>("video");

  return (
    <div className="ingest">
      <div className="ingest__tabs" role="tablist" aria-label="نوع المصدر">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={tab === item.id ? "kk-tag kk-tag--on" : "kk-tag"}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "video" ? <VideoIngest /> : <TextIngest kind={tab} />}
    </div>
  );
}

const COPY: Record<"article" | "pdf" | "notes", { intro: string; cta: string; waiting: string }> = {
  article: {
    intro: "الصق لينك مقال، والسيرفر هيجيب نصه ويكتبه مدخلة: ملخص، نقاط، مصطلحات، وفصول من عناوين المقال.",
    cta: "اقرا المقال واكتب المدخلة",
    waiting: "بقرا المقال وألخّصه…",
  },
  pdf: {
    intro: "ارفع ملف PDF (كتاب، شابتر، سلايدز)، وأنا أطلع نصه وأكتبه مدخلة بنفس الشكل.",
    cta: "اقرا الـ PDF واكتب المدخلة",
    waiting: "بقرا الملف وألخّصه…",
  },
  notes: {
    intro: "الصق نوتس كتبتها بنفسك، وأنا أنظمها فصول ومواضيع من غير ما أغيّر كلامك.",
    cta: "نظّم النوتس",
    waiting: "بنظّم النوتس…",
  },
};

/** One part's answer from the route. */
type PartAnswer = { kind: string; lessons?: unknown[]; message?: string };

/** What the page is doing, in the order it does it. */
type Stage = {
  phase: "reading" | "parts" | "merging";
  done: number;
  total: number;
  pages?: number;
  chars?: number;
};

/** Article, PDF or notes: one form, one route, one result. */
function TextIngest({ kind }: { kind: "article" | "pdf" | "notes" }) {
  const owner = useOwner();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [stage, setStage] = useState<Stage | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const session = owner.session;

  if (!owner.ready) return <p className="empty-note">لحظة…</p>;
  if (!session) return <OwnerSignIn signIn={owner.signIn} />;

  const copy = COPY[kind];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!session || pending) return;

    if (kind === "article" && url.trim().length < 10) {
      setResult({ kind: "error", message: "الصق لينك المقال كامل." });
      return;
    }
    if (kind === "pdf" && !file) {
      setResult({ kind: "error", message: "اختار ملف PDF الأول." });
      return;
    }
    if (kind === "notes" && notes.trim().length < 200) {
      setResult({ kind: "error", message: "النوتس قصيرة جدًا — محتاج كام سطر على الأقل." });
      return;
    }

    setPending(true);
    setResult(null);
    setStage({ phase: "reading", done: 0, total: 0 });
    try {
      const token = session.access_token;
      const auth = { Authorization: `Bearer ${token}` };
      const json = { ...auth, "Content-Type": "application/json" };

      // 1. Read the source once and learn how many parts it comes to. A book is
      // far more text than one request can carry, so the page asks first.
      let planResponse: Response;
      if (kind === "pdf" && file) {
        const form = new FormData();
        form.append("file", file);
        planResponse = await fetch("/api/entries/from-source", {
          method: "POST",
          headers: auth,
          body: form,
        });
      } else {
        planResponse = await fetch("/api/entries/from-source", {
          method: "POST",
          headers: json,
          body: JSON.stringify(
            kind === "article"
              ? { kind: "article", url: url.trim() }
              : { kind: "notes", text: notes, title: title.trim() },
          ),
        });
      }

      const plan = (await planResponse.json().catch(() => null)) as
        | {
            kind: "plan";
            source: string;
            title: string;
            pages: number;
            sourceUrl: string | null;
            total: number;
            chars: number;
            regions: { index: number; text: string; chapters?: string[] }[];
          }
        | Result
        | null;
      if (!plan) {
        setResult({ kind: "error", message: "مفيش رد من السيرفر، جرّب تاني." });
        return;
      }
      if (plan.kind !== "plan") {
        setResult(plan as Result);
        return;
      }

      // 2. One part at a time, so every request stays short and the whole
      // document gets read instead of its first slice.
      setStage({ phase: "parts", done: 0, total: plan.total, pages: plan.pages, chars: plan.chars });
      const lessons: unknown[] = [];
      for (const region of plan.regions) {
        setStage({ phase: "parts", done: region.index, total: plan.total, pages: plan.pages, chars: plan.chars });
        let part: PartAnswer | null = null;
        // The model account throttles per minute, so a part that comes back
        // "busy" is waited for and asked again instead of ending the run.
        for (let attempt = 0; attempt < 4; attempt += 1) {
          const retry = await fetch("/api/entries/from-source", {
            method: "POST",
            headers: json,
            body: JSON.stringify({
              mode: "region",
              kind: plan.source,
              title: plan.title,
              index: region.index,
              total: plan.total,
              text: region.text,
              chapters: region.chapters ?? [],
            }),
          });
          part = (await retry.json().catch(() => null)) as PartAnswer | null;
          if (part && part.kind === "region" && Array.isArray(part.lessons)) break;
          if (retry.status !== 503 || attempt === 3) break;
          await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 15000));
        }
        if (!part || part.kind !== "region" || !Array.isArray(part.lessons)) {
          setResult({ kind: "error", message: part?.message ?? "الجزء ده ماقدرتش أقراه، جرّب تاني." });
          return;
        }
        lessons.push(...part.lessons);
        setStage({ phase: "parts", done: region.index + 1, total: plan.total, pages: plan.pages, chars: plan.chars });
      }

      // 3. The entry itself, written from every part.
      setStage({ phase: "merging", done: plan.total, total: plan.total, pages: plan.pages, chars: plan.chars });
      const done = await fetch("/api/entries/from-source", {
        method: "POST",
        headers: json,
        body: JSON.stringify({
          mode: "finish",
          kind: plan.source,
          title: plan.title,
          pages: plan.pages,
          sourceUrl: plan.sourceUrl,
          excerpt: plan.regions[0]?.text ?? "",
          lessons,
        }),
      });

      const created = (await done.json().catch(() => null)) as Result | null;
      if (!created) {
        setResult({ kind: "error", message: "مفيش رد من السيرفر، جرّب تاني." });
        return;
      }
      setResult(created);
      if (created.kind === "created") {
        setUrl("");
        setNotes("");
        setTitle("");
        setFile(null);
      }
    } catch {
      setResult({ kind: "error", message: "الاتصال قطع وأنا بلخّص، جرّب تاني." });
    } finally {
      setPending(false);
      setStage(null);
    }
  }

  return (
    <form className="ingest__form" onSubmit={submit}>
      <p className="tracker__intro">{copy.intro}</p>

      {kind === "article" ? (
        <input
          className="ask__input"
          dir="ltr"
          type="url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://example.com/article"
          aria-label="لينك المقال"
        />
      ) : null}

      {kind === "pdf" ? (
        <input
          className="ask__input"
          type="file"
          accept="application/pdf,.pdf"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          aria-label="ملف PDF"
        />
      ) : null}

      {kind === "notes" ? (
        <>
          <input
            className="ask__input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="عنوان النوتس (اختياري)"
            aria-label="عنوان النوتس"
          />
          <textarea
            className="ask__input ingest__notes"
            rows={12}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="الصق النوتس هنا…"
            aria-label="النوتس"
          />
        </>
      ) : null}

      <div className="owner-actions">
        <button className="kk-btn kk-btn--primary" type="submit" disabled={pending}>
          {pending ? copy.waiting : copy.cta}
        </button>
      </div>

      {pending && stage ? <IngestProgress stage={stage} waiting={copy.waiting} /> : null}

      {result ? <IngestResult result={result} /> : null}
    </form>
  );
}

/**
 * Where the run has got to.
 *
 * A book takes minutes, not seconds, so the page says what it is doing at each
 * step: the source was split into this many parts, this is the part being read
 * now, and this is the merge at the end.
 */
function IngestProgress({ stage, waiting }: { stage: Stage; waiting: string }) {
  const order: Record<Stage["phase"], number> = { reading: 0, parts: 1, merging: 2 };
  const current = order[stage.phase];
  const reading = Math.min(stage.done + (stage.phase === "parts" ? 1 : 0), stage.total || 1);
  const pct = stage.total > 0 ? Math.round((stage.done / stage.total) * 100) : 0;

  const labels = [
    stage.pages && stage.pages > 1 ? `قراءة المصدر: ${stage.pages} صفحة` : "قراءة المصدر",
    stage.total > 1 ? `تلخيص الجزء ${reading} من ${stage.total}` : "تلخيص النص",
    "ربط الأجزاء وكتابة المدخلة",
  ];

  return (
    <div className="ask__draft" aria-live="polite">
      <h3>{waiting}</h3>
      <ol style={{ margin: "0 0 10px", paddingInlineStart: 20, lineHeight: 1.9 }}>
        {labels.map((label, i) => (
          <li
            key={label}
            style={{ opacity: i < current ? 0.6 : i === current ? 1 : 0.4, fontWeight: i === current ? 600 : 400 }}
          >
            {i < current ? "✓ " : ""}
            {label}
          </li>
        ))}
      </ol>
      <div style={{ height: 6, borderRadius: 999, background: "rgba(127,127,127,.25)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: "currentColor", transition: "width .3s" }} />
      </div>
      {stage.chars && stage.total > 1 ? (
        <p className="kk-meta" style={{ marginTop: 8 }}>
          المصدر {stage.chars.toLocaleString("en-US")} حرف، بيتقرا على {stage.total} أجزاء.
        </p>
      ) : null}
    </div>
  );
}

function IngestResult({ result }: { result: Result }) {
  if (result.kind === "created") {
    return (
      <div className="ask__draft">
        <h3>اتكتبت في الدفتر</h3>
        <p>
          <a className="kk-link" href={result.url}>
            {result.title}
          </a>
        </p>
        <p className="kk-meta">
          {result.lessons} فصل · {result.topics} موضوع · {result.subtopics} جزء
        </p>
      </div>
    );
  }
  if (result.kind === "exists") {
    return (
      <div className="ask__draft">
        <h3>المصدر ده متسجل قبل كده</h3>
        <p>
          <a className="kk-link" href={result.url}>
            {result.title}
          </a>
        </p>
      </div>
    );
  }
  return <p className="empty-note">{result.message ?? "حصلت مشكلة، جرّب تاني."}</p>;
}
