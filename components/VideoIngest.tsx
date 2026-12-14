"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createClient, type Session } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
// The same storage key the tracker uses, so one sign-in covers both pages.
const supabase = url && anonKey ? createClient(url, anonKey, { auth: { storageKey: "kk-tracker" } }) : null;

type Created = {
  kind: "created";
  slug: string;
  title: string;
  url: string;
  channel: string;
  minutes: number | null;
  lessons: number;
  topics: number;
  subtopics: number;
  action: "created" | "updated";
};

type Exists = { kind: "exists"; slug: string; title: string; url: string };
type Refused = {
  kind: "error" | "bad-url" | "no-transcript" | "too-long" | "busy" | "unauthorized";
  message?: string;
  title?: string;
  channel?: string;
};
type Result = Created | Exists | Refused;

/** The server does the work in stages, so the wait says what it is waiting on. */
const STAGES = [
  { after: 0, label: "بقرا ترجمة الفيديو…" },
  { after: 9, label: "بلخّص المحتوى…" },
  { after: 25, label: "بكتب الفصول والمصطلحات…" },
  { after: 45, label: "لسه شغال، الفيديو طويل…" },
];

export function VideoIngest() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [link, setLink] = useState("");
  const [pending, setPending] = useState(false);
  const [stage, setStage] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const started = useRef<number>(0);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (alive) setSession(data.session ?? null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // While a request is in flight, move the label along with the elapsed time.
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => {
      const seconds = (Date.now() - started.current) / 1000;
      let next = 0;
      STAGES.forEach((item, index) => {
        if (seconds >= item.after) next = index;
      });
      setStage(next);
    }, 1000);
    return () => clearInterval(timer);
  }, [pending]);

  async function submitGate(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || gateBusy) return;
    const address = email.trim().toLowerCase();
    if (!address.includes("@")) {
      setGateError("اكتب إيميلك كامل.");
      return;
    }
    if (password.length < 8) {
      setGateError("الباسورد ٨ حروف على الأقل.");
      return;
    }
    setGateBusy(true);
    setGateError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: address, password });
    setGateBusy(false);
    if (error) setGateError("الإيميل أو الباسورد غلط.");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!session || pending) return;
    const pasted = link.trim();
    if (pasted.length < 8) {
      setResult({ kind: "bad-url", message: "الصق لينك يوتيوب كامل." });
      return;
    }

    setPending(true);
    setStage(0);
    setResult(null);
    started.current = Date.now();

    try {
      const response = await fetch("/api/entries/from-video", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ url: pasted }),
      });
      const data = (await response.json().catch(() => null)) as Result | null;
      if (!data) {
        setResult({ kind: "error", message: "مفيش رد من السيرفر، جرّب تاني." });
        return;
      }
      setResult(data);
      if (data.kind === "created") setLink("");
    } catch {
      setResult({ kind: "error", message: "الاتصال قطع وأنا بلخّص، جرّب تاني." });
    } finally {
      setPending(false);
    }
  }

  if (!supabase) {
    return (
      <p className="empty-note">
        الصفحة دي محتاجة إعداد Supabase على السيرفر، وهو مش متظبط.
      </p>
    );
  }

  if (session === undefined) {
    return <p className="empty-note">لحظة…</p>;
  }

  if (!session) {
    return (
      <div className="tracker__gate">
        <form className="tracker__gate-form" onSubmit={submitGate}>
          <p className="tracker__gate-note">
            الصفحة دي خاصة بيك: دخول بنفس الحساب اللي بتستخدمه في المتابعة.
          </p>
          <input
            className="ask__input"
            type="email"
            dir="ltr"
            autoComplete="email"
            aria-label="الإيميل"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@gmail.com"
          />
          <input
            className="ask__input"
            type="password"
            dir="ltr"
            aria-label="الباسورد"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
          />
          <div className="app__buttons">
            <button className="kk-btn kk-btn--primary" type="submit" disabled={gateBusy}>
              {gateBusy ? "لحظة…" : "دخول"}
            </button>
          </div>
        </form>
        {gateError ? <p className="empty-note">{gateError}</p> : null}
      </div>
    );
  }

  return (
    <div className="video-add">
      <form className="ask__form" onSubmit={submit}>
        <input
          className="ask__input"
          type="url"
          dir="ltr"
          value={link}
          onChange={(event) => setLink(event.target.value)}
          placeholder="https://www.youtube.com/watch?v=…"
          aria-label="لينك الفيديو"
          disabled={pending}
          maxLength={500}
        />
        <button className="kk-btn kk-btn--primary" type="submit" disabled={pending}>
          {pending ? "بيشتغل…" : "لخّصها"}
        </button>
      </form>

      <p className="ask__note">
        الصق لينك فيديو من يوتيوب، وأنا أقرا الترجمة وأكتب المدخلة بنفس شكل الدفتر:
        عنوان، ملخص، نقاط، مصطلحات، والفصول بتوقيتاتها.
      </p>

      <div className="ask__result" aria-live="polite">
        {pending ? (
          <div className="video-add__pending">
            <p className="ask__text">{STAGES[stage]?.label ?? STAGES[0]?.label}</p>
            <p className="ask__note">
              الفيديو الطويل بياخد لحد دقيقة. سيب الصفحة مفتوحة.
            </p>
          </div>
        ) : null}

        {result?.kind === "created" ? (
          <div className="video-add__card">
            <p className="ask__text">
              {result.action === "updated" ? "حدّثت المدخلة:" : "المدخلة اتكتبت:"}{" "}
              <Link className="kk-link" href={`/n/${result.slug}`}>
                {result.title}
              </Link>
            </p>
            <p className="ask__note">
              {[
                result.channel,
                result.minutes ? `${result.minutes} دقيقة` : null,
                `${result.lessons} فصل`,
                `${result.topics} موضوع`,
                result.subtopics > 0 ? `${result.subtopics} موضوع فرعي` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <p className="ask__note">
              <Link className="kk-link" href={`/n/${result.slug}`}>
                افتح المدخلة
              </Link>
            </p>
          </div>
        ) : null}

        {result?.kind === "exists" ? (
          <div className="video-add__card">
            <p className="ask__text">
              الفيديو ده متسجل قبل كده:{" "}
              <Link className="kk-link" href={`/n/${result.slug}`}>
                {result.title}
              </Link>
            </p>
            <p className="ask__note">مش هعمل مدخلة تانية لنفس الفيديو.</p>
          </div>
        ) : null}

        {result && result.kind !== "created" && result.kind !== "exists" ? (
          <div className="video-add__card video-add__card--error">
            {result.title ? (
              <p className="ask__text">
                {result.title}
                {result.channel ? ` — ${result.channel}` : ""}
              </p>
            ) : null}
            <p className="ask__note">{result.message ?? "حصلت مشكلة، جرّب تاني."}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
