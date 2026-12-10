"use client";

import Link from "next/link";
import { useState } from "react";

type Source = { slug: string; title: string };

type Draft = {
  title: string;
  summary: string;
  points: string[];
  terms: { term: string; meaning: string }[];
  tags: string[];
  takeaway: string;
};

type Result =
  | { kind: "answer"; answer: string; sources: Source[] }
  | { kind: "not-in-notes"; nearest: Source[] }
  | { kind: "passages"; sources: Source[]; busy?: boolean }
  | { kind: "draft"; draft: Draft; saved: boolean }
  | { kind: "error"; message: string };

async function ask(body: { question: string; action?: "answer" | "draft" }): Promise<Result> {
  const response = await fetch("/api/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as Result | null;
  if (!data) return { kind: "error", message: "مفيش رد من السيرفر، جرّب تاني." };
  return data;
}

function Sources({ items, label }: { items: Source[]; label: string }) {
  if (items.length === 0) return null;
  return (
    <div className="ask__sources">
      <span className="kk-meta-ar">{label}</span>
      <ul>
        {items.map((item) => (
          <li key={item.slug}>
            <Link className="kk-link" href={`/n/${item.slug}`}>
              {item.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AskBox({ modelReady }: { modelReady: boolean }) {
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [draftPending, setDraftPending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (text.length < 3 || pending) return;
    setPending(true);
    setResult(null);
    try {
      setResult(await ask({ question: text }));
    } finally {
      setPending(false);
    }
  }

  async function writeDraft() {
    setDraftPending(true);
    try {
      setResult(await ask({ question: question.trim(), action: "draft" }));
    } finally {
      setDraftPending(false);
    }
  }

  return (
    <section className="page" aria-labelledby="ask">
      <div className="section-head">
        <h2 id="ask">اسأل كشكول</h2>
      </div>

      <div className="ask">
        <form className="ask__form" onSubmit={submit}>
          <input
            className="ask__input"
            type="text"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="اسأل سؤال، وأنا أدور في اللي مكتوب هنا"
            aria-label="سؤالك لكشكول"
            maxLength={500}
          />
          <button className="kk-btn kk-btn--primary" type="submit" disabled={pending}>
            {pending ? "بيدور…" : "اسأل"}
          </button>
        </form>

        {modelReady ? null : (
          <p className="ask__note ask__note--setup">
            البحث في المدخلات شغال دلوقتي. الإجابة المكتوبة بتظهر أول ما مفتاح
            النموذج يتظبط على السيرفر.
          </p>
        )}

        <div className="ask__result" aria-live="polite">
          {result?.kind === "answer" ? (
            <>
              <p className="ask__text">{result.answer}</p>
              <Sources items={result.sources} label="المدخلات اللي استخدمتها" />
            </>
          ) : null}

          {result?.kind === "passages" ? (
            <>
              <p className="ask__note">
                {result.busy
                  ? "النموذج مشغول دلوقتي، فدي المدخلات اللي تخص سؤالك:"
                  : "لقيت المدخلات دي عن الموضوع:"}
              </p>
              <Sources items={result.sources} label="مدخلات قريبة" />
            </>
          ) : null}

          {result?.kind === "not-in-notes" ? (
            <>
              <p className="ask__note">
                {modelReady
                  ? "مفيش عندي حاجة عن ده في المدخلات. أقدر أكتبلك مسودة إدخال تبدأ بيها، بس اعرف إنها من معرفة النموذج مش من اللي أنا كتبته، وهتتحفظ كمسودة مش منشورة."
                  : "مفيش عندي حاجة عن ده في المدخلات."}
              </p>
              {modelReady ? (
                <button
                  className="kk-btn"
                  type="button"
                  onClick={writeDraft}
                  disabled={draftPending}
                >
                  {draftPending ? "بيكتب…" : "اكتب مسودة"}
                </button>
              ) : null}
              <Sources items={result.nearest} label="أقرب حاجة عندي" />
            </>
          ) : null}

          {result?.kind === "draft" ? (
            <article className="ask__draft">
              <span className="kk-meta">Draft</span>
              <h3>{result.draft.title}</h3>
              <p>{result.draft.summary}</p>
              {result.draft.points.length > 0 ? (
                <ul>
                  {result.draft.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              ) : null}
              <p className="ask__note">
                {result.saved
                  ? "اتحفظت في الداتا كمسودة. مش منشورة، وهتظهرلك لما تنشرها بنفسك."
                  : "المسودة دي مش متحفوظة. انسخها من هنا وحطها بنفسك."}
              </p>
            </article>
          ) : null}

          {result?.kind === "error" ? <p className="ask__note">{result.message}</p> : null}
        </div>
      </div>
    </section>
  );
}
