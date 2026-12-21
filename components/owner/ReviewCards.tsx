"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { OwnerSignIn } from "./OwnerSignIn";
import { ownerFetch, useOwner } from "./useOwner";

type Card = {
  slug: string;
  title: string;
  label: string;
  prompt: string;
  answer: string;
  points: string[];
};

type Data = { deck: Card[]; reviewed: number; total: number };

/**
 * The daily card: one thing from an entry he has not looked at in a while, the
 * answer behind a tap, and two buttons that decide when it comes back.
 */
export function ReviewCards() {
  const owner = useOwner();
  const [data, setData] = useState<Data | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [tally, setTally] = useState({ known: 0, forgotten: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = owner.session;

  const load = useCallback(async () => {
    if (!session) return;
    const response = await ownerFetch(session, { method: "GET" }, "/api/entries/review");
    if (!response.ok) {
      setError(response.status === 401 ? "الجلسة انتهت، ادخل تاني." : "مش قادر أجيب كروت النهاردة.");
      return;
    }
    setError(null);
    setData((await response.json()) as Data);
    setIndex(0);
    setRevealed(false);
  }, [session]);

  useEffect(() => {
    if (session) void load();
    else setData(null);
  }, [session, load]);

  if (!owner.ready) return <p className="empty-note">بفتح…</p>;
  if (!session) return <OwnerSignIn signIn={owner.signIn} />;
  if (error) return <p className="empty-note">{error}</p>;
  if (!data) return <p className="empty-note">بجيب كروت النهاردة…</p>;

  const deck = Array.isArray(data.deck) ? data.deck : [];
  const card = deck[index];

  async function answer(result: "known" | "forgotten") {
    if (!session || !card || busy) return;
    setBusy(true);
    const response = await ownerFetch(session, {
      method: "POST",
      body: JSON.stringify({ slug: card.slug, result }),
    }, "/api/entries/review");
    setBusy(false);
    if (!response.ok) {
      setError("مش قادر أسجّل الإجابة، جرّب تاني.");
      return;
    }
    setTally((current) => ({
      known: current.known + (result === "known" ? 1 : 0),
      forgotten: current.forgotten + (result === "forgotten" ? 1 : 0),
    }));
    setRevealed(false);
    setIndex((current) => current + 1);
  }

  if (!card) {
    return (
      <div className="review">
        <div className="review__done">
          <p className="review__done-title">خلصت مراجعة النهاردة.</p>
          <p className="review__done-line">
            {tally.known} فاكره، و{tally.forgotten} نسيته.
          </p>
          <p className="kk-meta">
            اللي قلت عليه نسيته هيرجعلك بكرة، واللي فاكره بعد ٣ أيام وبعدها كل مرة أطول.
          </p>
          <div className="owner-actions">
            <button className="kk-btn" type="button" onClick={() => void load()}>
              هات كروت تانية
            </button>
            <Link className="kk-btn" href="/drafts">
              المسودات
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="review">
      <div className="review__bar">
        <span className="kk-meta">
          {index + 1} من {deck.length}
        </span>
        <span className="kk-meta">
          فاكره {tally.known} · نسيته {tally.forgotten}
        </span>
      </div>

      <article className="review__card">
        <span className="review__label">{card.label}</span>
        <p className="review__prompt">{card.prompt}</p>

        {revealed ? (
          <>
            <div className="review__answer">
              {card.answer ? <p>{card.answer}</p> : null}
              {card.points.length > 0 ? (
                <ul className="points">
                  {card.points.map((point, pointIndex) => (
                    <li key={`${card.slug}-${pointIndex}`}>{point}</li>
                  ))}
                </ul>
              ) : null}
              <p className="review__source">
                من مدخلة: <Link href={`/n/${card.slug}`}>{card.title}</Link>
              </p>
            </div>
            <div className="owner-actions">
              <button
                className="kk-btn kk-btn--primary"
                type="button"
                onClick={() => void answer("known")}
                disabled={busy}
              >
                فاكره
              </button>
              <button className="kk-btn" type="button" onClick={() => void answer("forgotten")} disabled={busy}>
                نسيته
              </button>
            </div>
          </>
        ) : (
          <button className="kk-btn kk-btn--primary" type="button" onClick={() => setRevealed(true)}>
            شوف الإجابة
          </button>
        )}
      </article>
    </div>
  );
}
