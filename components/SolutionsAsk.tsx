"use client";

import Link from "next/link";
import { useState } from "react";

type Source = { slug: string; title: string };
type Result =
  | { kind: "answer"; answer: string; sources: Source[] }
  | { kind: "none"; nearest: Source[] }
  | { kind: "passages"; sources: Source[]; busy?: boolean }
  | { kind: "error"; message: string };

function Sources({ items, label }: { items: Source[]; label: string }) {
  if (items.length === 0) return null;
  return (
    <div className="ask__sources">
      <span className="kk-meta-ar">{label}</span>
      <ul>
        {items.map((item) => (
          <li key={item.slug}>
            <Link className="kk-link" href={`/solutions/${item.slug}`}>
              {item.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SolutionsAsk() {
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (value.length < 3 || pending) return;
    setPending(true);
    setResult(null);
    try {
      const response = await fetch("/api/solutions/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ error: value }),
      });
      const data = (await response.json().catch(() => null)) as Result | null;
      setResult(data ?? { kind: "error", message: "مفيش رد من السيرفر، جرّب تاني." });
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="page" aria-labelledby="ask-solutions">
      <div className="section-head">
        <h2 id="ask-solutions">الصق الخطأ</h2>
      </div>
      <div className="ask">
        <form onSubmit={submit}>
          <textarea
            className="ask__input"
            style={{ width: "100%", minHeight: "7rem", direction: "ltr", textAlign: "left", fontFamily: "var(--kk-font-mono)", fontSize: 13, resize: "vertical" }}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="الصق الخطأ زي ما ظهر لك، أو اكتب وصف المشكلة"
            aria-label="الخطأ أو المشكلة"
            maxLength={3000}
          />
          <div style={{ marginBlockStart: "var(--kk-space-3)" }}>
            <button className="kk-btn kk-btn--primary" type="submit" disabled={pending}>
              {pending ? "بيدور…" : "لخّص وهات الحلول"}
            </button>
          </div>
        </form>

        <div className="ask__result" aria-live="polite">
          {result?.kind === "answer" ? (
            <>
              <p className="ask__text" style={{ whiteSpace: "pre-line" }}>{result.answer.replace(/```\w*\n?/g, "")}</p>
              <Sources items={result.sources} label="الحلول اللي استخدمتها" />
            </>
          ) : null}
          {result?.kind === "passages" ? (
            <>
              <p className="ask__note">
                {result.busy ? "النموذج مشغول دلوقتي، فدي الحلول القريبة:" : "الحلول دي قريبة من الخطأ:"}
              </p>
              <Sources items={result.sources} label="حلول قريبة" />
            </>
          ) : null}
          {result?.kind === "none" ? (
            <>
              <p className="ask__note">مفيش حل للخطأ ده في كشكول لسه.</p>
              <Sources items={result.nearest} label="أقرب حاجة عندي" />
            </>
          ) : null}
          {result?.kind === "error" ? <p className="ask__note">{result.message}</p> : null}
        </div>
      </div>
    </section>
  );
}
