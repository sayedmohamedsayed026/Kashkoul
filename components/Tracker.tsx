"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, type Session } from "@supabase/supabase-js";

import { daysBetween, isDraft, replyState, type ApplicationRow } from "@/lib/tracker";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = url && anonKey ? createClient(url, anonKey, { auth: { storageKey: "kk-tracker" } }) : null;

function todayISO(): string {
  // en-CA gives YYYY-MM-DD, and it is the reader's own calendar day.
  return new Date().toLocaleDateString("en-CA");
}

async function api(path: string, init: RequestInit & { token: string }) {
  const { token, ...rest } = init;
  const response = await fetch(path, {
    ...rest,
    cache: "no-store",
    headers: {
      ...(rest.headers ?? {}),
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
  return response;
}

function Inferred({ show }: { show: boolean }) {
  if (!show) return null;
  return <span className="app__inferred">مستنتج</span>;
}

type Draft = {
  company: string;
  role: string;
  field: string;
  stack: string;
  replied: boolean;
  notes: string;
};

function draftFrom(row: ApplicationRow): Draft {
  return {
    company: row.company,
    role: row.role ?? "",
    field: row.field ?? "",
    stack: row.stack.join(", "),
    replied: row.replied,
    notes: row.notes ?? "",
  };
}

export function Tracker() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [rows, setRows] = useState<ApplicationRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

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

  const load = useCallback(async (active: Session) => {
    const response = await api("/api/tracker", { token: active.access_token, method: "GET" });
    if (!response.ok) {
      setLoadError(response.status === 401 ? "الجلسة انتهت، ادخل تاني." : "مش قادر أجيب القايمة دلوقتي.");
      return;
    }
    const data = (await response.json()) as { applications: ApplicationRow[] };
    setLoadError(null);
    setRows(data.applications);
  }, []);

  useEffect(() => {
    if (session) void load(session);
    else setRows([]);
  }, [session, load]);

  const today = todayISO();

  const summary = useMemo(() => {
    if (rows.length === 0) return null;
    const waiting = rows.filter((row) => !row.replied && !isDraft(row));
    const oldest = waiting.reduce<ApplicationRow | null>((worst, row) => {
      if (!worst) return row;
      return daysBetween(row.applied_at, today) > daysBetween(worst.applied_at, today) ? row : worst;
    }, null);
    return {
      total: rows.length,
      waiting: waiting.length,
      drafts: rows.filter(isDraft).length,
      oldest: oldest && daysBetween(oldest.applied_at, today) >= 7 ? oldest : null,
    };
  }, [rows, today]);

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

    if (mode === "signup") {
      const response = await fetch("/api/tracker/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address, password }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
        setGateBusy(false);
        setGateError(
          data.error === "closed"
            ? "فيه حساب على الموقع ده بالفعل، سجّل دخول."
            : data.message ?? "مش قادر أعمل الحساب دلوقتي، جرّب تاني.",
        );
        return;
      }
    }

    const { error } = await supabase.auth.signInWithPassword({ email: address, password });
    setGateBusy(false);
    if (error) {
      setGateError(
        mode === "signup" ? "الحساب اتعمل بس الدخول فشل، جرّب تدخل." : "الإيميل أو الباسورد غلط.",
      );
    }
  }

  async function save(id: string) {
    if (!session || !draft) return;
    setSaving(true);
    try {
      const response = await api("/api/tracker", {
        token: session.access_token,
        method: "PATCH",
        body: JSON.stringify({
          id,
          company: draft.company.trim(),
          role: draft.role.trim() || null,
          field: draft.field.trim() || null,
          stack: draft.stack
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
          replied: draft.replied,
          notes: draft.notes.trim() || null,
        }),
      });
      if (!response.ok) {
        setLoadError("مش قادر أحفظ التعديل، جرّب تاني.");
        return;
      }
      const data = (await response.json()) as { application: ApplicationRow };
      setRows((current) => current.map((row) => (row.id === id ? data.application : row)));
      setEditing(null);
      setDraft(null);
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!session) return;
    if (!window.confirm("أمسح التقديم ده من القايمة؟")) return;
    const response = await api("/api/tracker", {
      token: session.access_token,
      method: "DELETE",
      body: JSON.stringify({ id }),
    });
    if (response.ok) setRows((current) => current.filter((row) => row.id !== id));
  }

  if (!supabase) {
    return <p className="empty-note">المتغيرات بتاعة قاعدة البيانات مش متظبطة على السيرفر.</p>;
  }

  if (session === undefined) {
    return <p className="empty-note">بفتح…</p>;
  }

  if (!session) {
    return (
      <div className="tracker__gate">
        <form className="tracker__gate-form" onSubmit={submitGate}>
          <p className="tracker__gate-note">
            {mode === "signin"
              ? "الصفحة دي خاصة بيك: دخول بالإيميل والباسورد."
              : "أول مرة: اختار إيميل وباسورد. بعد الحساب الأول التسجيل بيتقفل، ومحدش يقدر يعمل حساب تاني."}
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
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
          />
          <div className="app__buttons">
            <button className="kk-btn kk-btn--primary" type="submit" disabled={gateBusy}>
              {gateBusy ? "لحظة…" : mode === "signin" ? "دخول" : "اعمل الحساب"}
            </button>
            <button
              className="kk-btn"
              type="button"
              onClick={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                setGateError(null);
              }}
            >
              {mode === "signin" ? "أول مرة؟ اعمل حساب" : "عندي حساب، دخول"}
            </button>
          </div>
        </form>
        {gateError ? <p className="empty-note">{gateError}</p> : null}
      </div>
    );
  }

  return (
    <div className="tracker">
      <div className="tracker__bar">
        <span className="kk-meta">{session.user.email}</span>
        <button className="kk-btn" type="button" onClick={() => void supabase.auth.signOut()}>
          خروج
        </button>
      </div>

      {loadError ? <p className="empty-note">{loadError}</p> : null}

      {summary ? (
        <p className="tracker__summary">
          قدمت في <span className="kk-meta">{summary.total}</span> شركة،{" "}
          <span className="kk-meta">{summary.waiting}</span> لسه مستني رد.
          {summary.drafts > 0 ? (
            <>
              {" "}
              و<span className="kk-meta">{summary.drafts}</span> مسودة لسه مابعتهاش.
            </>
          ) : null}
          {summary.oldest ? (
            <>
              {" "}
              أقدم واحد لسه مردّش: <strong>{summary.oldest.company}</strong>، عدّى{" "}
              <span className="kk-meta">{daysBetween(summary.oldest.applied_at, today)}</span> يوم.
            </>
          ) : null}
        </p>
      ) : null}

      {rows.length === 0 && !loadError ? (
        <p className="empty-note">مفيش تقديمات متسجلة لسه.</p>
      ) : null}

      <ul className="tracker__list">
        {rows.map((row) => {
          const days = daysBetween(row.applied_at, today);
          const isEditing = editing === row.id && draft;
          return (
            <li key={row.id} className="app">
              <div className="app__head">
                <h3 className="app__company">{row.company}</h3>
                {row.role ? <span className="app__role">{row.role}</span> : null}
              </div>

              <div className="app__line">
                <span className="kk-meta">{row.applied_at}</span>
                <span
                  className={
                    row.replied
                      ? "app__state app__state--replied"
                      : isDraft(row)
                        ? "app__state app__state--draft"
                        : "app__state"
                  }
                >
                  {replyState(row, today)}
                </span>
                {row.replied && row.replied_at ? (
                  <span className="kk-meta">رد في {row.replied_at}</span>
                ) : null}
                {row.company_domain ? (
                  <a
                    className="kk-link app__domain"
                    href={`https://${row.company_domain}`}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    {row.company_domain}
                  </a>
                ) : null}
              </div>

              {isEditing ? (
                <div className="app__edit">
                  <label className="kk-meta-ar">
                    الشركة
                    <input
                      className="ask__input"
                      value={draft.company}
                      onChange={(event) => setDraft({ ...draft, company: event.target.value })}
                    />
                  </label>
                  <label className="kk-meta-ar">
                    الوظيفة
                    <input
                      className="ask__input"
                      value={draft.role}
                      onChange={(event) => setDraft({ ...draft, role: event.target.value })}
                    />
                  </label>
                  <label className="kk-meta-ar">
                    المجال
                    <input
                      className="ask__input"
                      value={draft.field}
                      onChange={(event) => setDraft({ ...draft, field: event.target.value })}
                    />
                  </label>
                  <label className="kk-meta-ar">
                    الأدوات (بينهم فاصلة)
                    <input
                      className="ask__input"
                      dir="ltr"
                      value={draft.stack}
                      onChange={(event) => setDraft({ ...draft, stack: event.target.value })}
                    />
                  </label>
                  <label className="app__check kk-meta-ar">
                    <input
                      type="checkbox"
                      checked={draft.replied}
                      onChange={(event) => setDraft({ ...draft, replied: event.target.checked })}
                    />
                    ردّوا عليّا
                  </label>
                  <label className="kk-meta-ar">
                    ملاحظة
                    <textarea
                      className="ask__input app__notes"
                      rows={2}
                      value={draft.notes}
                      onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                    />
                  </label>
                  <div className="app__buttons">
                    <button
                      className="kk-btn kk-btn--primary"
                      type="button"
                      disabled={saving}
                      onClick={() => void save(row.id)}
                    >
                      {saving ? "بيحفظ…" : "احفظ"}
                    </button>
                    <button
                      className="kk-btn"
                      type="button"
                      onClick={() => {
                        setEditing(null);
                        setDraft(null);
                      }}
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="app__facts">
                    <div className="app__fact">
                      <span className="kk-meta-ar">المجال</span>
                      <span>{row.field ?? "مش معروف"}</span>
                      <Inferred show={Boolean(row.field) && row.field_inferred} />
                    </div>
                    <div className="app__fact">
                      <span className="kk-meta-ar">الأدوات</span>
                      {row.stack.length > 0 ? (
                        <span className="app__stack">
                          {row.stack.map((item) => (
                            <span key={item} className="app__tool">
                              {item}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span>مش معروفة</span>
                      )}
                      <Inferred show={row.stack.length > 0 && row.stack_inferred} />
                      {row.stack_source ? (
                        <a
                          className="kk-link app__source"
                          href={row.stack_source}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          المصدر
                        </a>
                      ) : null}
                    </div>
                    {row.notes ? <p className="app__note">{row.notes}</p> : null}
                  </div>

                  <div className="app__buttons">
                    <button
                      className="kk-btn"
                      type="button"
                      onClick={() => {
                        setEditing(row.id);
                        setDraft(draftFrom(row));
                      }}
                    >
                      صحّح
                    </button>
                    <button className="kk-btn" type="button" onClick={() => void remove(row.id)}>
                      امسح
                    </button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
