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

/** Article, PDF or notes: one form, one route, one result. */
function TextIngest({ kind }: { kind: "article" | "pdf" | "notes" }) {
  const owner = useOwner();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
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
    try {
      let response: Response;
      if (kind === "pdf" && file) {
        const form = new FormData();
        form.append("file", file);
        response = await fetch("/api/entries/from-source", {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: form,
        });
      } else {
        response = await fetch("/api/entries/from-source", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify(
            kind === "article"
              ? { kind: "article", url: url.trim() }
              : { kind: "notes", text: notes, title: title.trim() },
          ),
        });
      }

      const data = (await response.json().catch(() => null)) as Result | null;
      if (!data) {
        setResult({ kind: "error", message: "مفيش رد من السيرفر، جرّب تاني." });
        return;
      }
      setResult(data);
      if (data.kind === "created") {
        setUrl("");
        setNotes("");
        setTitle("");
        setFile(null);
      }
    } catch {
      setResult({ kind: "error", message: "الاتصال قطع وأنا بلخّص، جرّب تاني." });
    } finally {
      setPending(false);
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

      {result ? <IngestResult result={result} /> : null}
    </form>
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
