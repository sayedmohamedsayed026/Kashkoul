"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient, type Session } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const supabase = url && anonKey ? createClient(url, anonKey, { auth: { storageKey: "kk-tracker" } }) : null;

/** The worker keeps the last notification it received here, so the page can show it. */
const PUSH_CACHE = "kashkoul-push";
const LAST_PUSH = "/__last-push";

type LastPush = { title?: string; body?: string; detail?: string; at?: string };

type Status = {
  push: boolean;
  google: boolean;
  devices: number;
  gmail: { connected: boolean; account: string | null; since: string | null };
  last: { kind: string; title: string; sent: number; created_at: string } | null;
};

function decodeKey(base64: string): Uint8Array {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function when(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Turning notifications on, on this device.
 *
 * Nothing here decides anything on its own: the browser asks its push service
 * for a subscription, the page hands that subscription to the server, and the
 * server is the only thing that can send to it. Turning it off asks the browser
 * to forget the subscription and tells the server to drop the row.
 */
export function PushSettings() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [support, setSupport] = useState<"checking" | "ok" | "none">("checking");
  const [iosHint, setIosHint] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unknown">("unknown");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState<"on" | "off" | "test" | "gmail" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [lastPush, setLastPush] = useState<LastPush | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [gateError, setGateError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (alive) setSession(data.session ?? null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const readLastPush = useCallback(async () => {
    try {
      const cache = await caches.open(PUSH_CACHE);
      const hit = await cache.match(LAST_PUSH);
      if (hit) setLastPush((await hit.json()) as LastPush);
    } catch {
      // No cache means nothing arrived yet; that is not an error.
    }
  }, []);

  const refreshStatus = useCallback(async (active: Session) => {
    const response = await fetch("/api/push/status", {
      headers: { Authorization: `Bearer ${active.access_token}` },
      cache: "no-store",
    });
    if (!response.ok) return;
    setStatus((await response.json()) as Status);
  }, []);

  useEffect(() => {
    const supported =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setSupport(supported ? "ok" : "none");
    if (!supported) return;

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const installed =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIosHint(isIOS && !installed);
    setPermission(Notification.permission);
    void readLastPush();

    void navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((existing) => setSubscribed(Boolean(existing)))
      .catch(() => setSubscribed(false));
  }, [readLastPush]);

  useEffect(() => {
    if (session) void refreshStatus(session);
  }, [session, refreshStatus]);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const address = email.trim().toLowerCase();
    if (!address.includes("@") || password.length < 8) {
      setGateError("الإيميل كامل والباسورد ٨ حروف على الأقل.");
      return;
    }
    setBusy("on");
    setGateError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: address, password });
    setBusy(null);
    if (signInError) setGateError("الإيميل أو الباسورد غلط. (ده نفس حساب صفحة متابعة التقديمات.)");
  }

  async function enable() {
    if (!session) return;
    if (!vapidKey) {
      setError("مفتاح الإشعارات العام مش متظبط على السيرفر (NEXT_PUBLIC_VAPID_PUBLIC_KEY).");
      return;
    }
    setBusy("on");
    setError(null);
    setNote(null);
    try {
      const asked = await Notification.requestPermission();
      setPermission(asked);
      if (asked !== "granted") {
        setError(
          asked === "denied"
            ? "المتصفح رافض الإشعارات للموقع ده. من إعدادات الموقع في المتصفح، اسمح بالإشعارات، وبعدين جرّب تاني."
            : "لازم توافق على الإشعارات عشان توصلك.",
        );
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeKey(vapidKey) as BufferSource,
        }));

      const raw = subscription.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          endpoint: raw.endpoint,
          keys: raw.keys,
          label: navigator.userAgent.includes("iPhone") ? "iPhone" : undefined,
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { message?: string };
        setError(data.message ?? "السيرفر مرحبش بالاشتراك، جرّب تاني.");
        return;
      }

      setSubscribed(true);
      setNote("الإشعارات اتفعّلت على الجهاز ده. جرّب زرار الإشعار التجريبي.");
      void refreshStatus(session);
    } catch (problem) {
      setError(`مش قادر أفعّل الإشعارات: ${(problem as Error).message}`);
    } finally {
      setBusy(null);
    }
  }

  async function disable() {
    if (!session) return;
    setBusy("off");
    setError(null);
    setNote(null);
    try {
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const endpoint = existing?.endpoint;
      await existing?.unsubscribe();
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ endpoint }),
      });
      setSubscribed(false);
      setNote("الإشعارات اتقفلت على الجهاز ده.");
      void refreshStatus(session);
    } finally {
      setBusy(null);
    }
  }

  async function sendTest() {
    if (!session) return;
    setBusy("test");
    setError(null);
    setNote(null);
    try {
      const response = await fetch("/api/push/test", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string; sent?: number; removed?: number };
      if (!response.ok) {
        setError(data.message ?? "الإشعار التجريبي مابعتهوش.");
        return;
      }
      setNote(data.message ?? "اتبعت.");
      // The worker stores what it receives; give it a moment to arrive.
      window.setTimeout(() => void readLastPush(), 1500);
      window.setTimeout(() => void readLastPush(), 4000);
      void refreshStatus(session);
    } finally {
      setBusy(null);
    }
  }

  async function connectGmail() {
    if (!session) return;
    setBusy("gmail");
    setError(null);
    setNote(null);
    try {
      const response = await fetch("/api/push/gmail/connect", {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
      });
      const data = (await response.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!response.ok || !data.url) {
        setError(data.message ?? "مش قادر أفتح صفحة ربط جيميل.");
        return;
      }
      window.location.href = data.url;
    } finally {
      setBusy(null);
    }
  }

  if (!supabase) {
    return <p className="empty-note">المتغيرات بتاعة قاعدة البيانات مش متظبطة على السيرفر.</p>;
  }

  if (session === undefined) return <p className="empty-note">بفتح…</p>;

  if (!session) {
    return (
      <div className="tracker__gate">
        <form className="tracker__gate-form" onSubmit={signIn}>
          <p className="tracker__gate-note">
            صفحة الإشعارات خاصة بيك زي صفحة التقديمات، بنفس الحساب: دخول بالإيميل والباسورد.
          </p>
          <input
            className="ask__input"
            type="email"
            dir="ltr"
            autoComplete="email"
            aria-label="الإيميل"
            placeholder="you@gmail.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <input
            className="ask__input"
            type="password"
            dir="ltr"
            autoComplete="current-password"
            aria-label="الباسورد"
            placeholder="••••••••"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <div className="app__buttons">
            <button className="kk-btn kk-btn--primary" type="submit" disabled={busy !== null}>
              {busy === "on" ? "لحظة…" : "دخول"}
            </button>
          </div>
        </form>
        {gateError ? <p className="empty-note">{gateError}</p> : null}
      </div>
    );
  }

  return (
    <div className="push">
      {support === "none" ? (
        <div className="push__card">
          <h3 className="push__title">المتصفح ده مش بيدعم الإشعارات</h3>
          <p className="push__text">
            جرّب كروم على الأندرويد، أو سفاري بعد ما تضيف الموقع للشاشة الرئيسية على الآيفون.
          </p>
        </div>
      ) : (
        <div className="push__card">
          <h3 className="push__title">إشعارات على الجهاز ده</h3>
          <p className="push__text">
            رسالة كل ما تنزل مدخلة أو حل جديد، ورسالة كل صباح فيها مين ردّ ومين لسه مستني وقد إيه.
          </p>

          {iosHint ? (
            <p className="push__hint">
              على الآيفون لازم تضيف كشكول للشاشة الرئيسية الأول (زرار المشاركة ← «إضافة إلى الشاشة
              الرئيسية»)، وتفتحه من الأيقونة دي. سفاري مش بيسمح بالإشعارات للمواقع العادية.
            </p>
          ) : null}

          <div className="app__buttons">
            {subscribed ? (
              <>
                <button className="kk-btn kk-btn--primary" type="button" onClick={sendTest} disabled={busy !== null}>
                  {busy === "test" ? "بيبعت…" : "ابعت إشعار تجريبي"}
                </button>
                <button className="kk-btn" type="button" onClick={disable} disabled={busy !== null}>
                  {busy === "off" ? "بيقفل…" : "اقفل الإشعارات على الجهاز ده"}
                </button>
              </>
            ) : (
              <button className="kk-btn kk-btn--primary" type="button" onClick={enable} disabled={busy !== null}>
                {busy === "on" ? "بيفعّل…" : "فعّل الإشعارات"}
              </button>
            )}
          </div>

          <p className="push__meta">
            الحالة:{" "}
            {subscribed
              ? "مفعّلة على الجهاز ده"
              : permission === "denied"
                ? "المتصفح رافض الإشعارات للموقع"
                : "مش مفعّلة على الجهاز ده"}
            {status ? ` · أجهزة مفعّلة على السيرفر: ${status.devices}` : ""}
            {status && !status.push ? " · مفاتيح الإرسال مش متظبطة على السيرفر" : ""}
          </p>

          {note ? <p className="push__note">{note}</p> : null}
          {error ? <p className="push__error">{error}</p> : null}

          {lastPush?.title ? (
            <div className="push__last">
              <span className="kk-meta">آخر إشعار وصل للجهاز ده: {when(lastPush.at)}</span>
              <strong>{lastPush.title}</strong>
              {lastPush.body ? <span className="push__last-body">{lastPush.body}</span> : null}
            </div>
          ) : null}
        </div>
      )}

      <div className="push__card">
        <h3 className="push__title">قراءة جيميل للردود</h3>
        <p className="push__text">
          عشان أعرف مين ردّ، لازم إذن قراءة على {status?.gmail.account ?? "sayedmohamedsayed026@gmail.com"}.
          قراءة بس: مفيش إرسال ولا تعديل ولا مسح لأي رسالة.
        </p>
        <p className="push__meta">
          {status?.gmail.connected
            ? `مربوط${status.gmail.account ? `: ${status.gmail.account}` : ""}${status.gmail.since ? ` · من ${when(status.gmail.since)}` : ""}`
            : status && !status.google
              ? "إعدادات جوجل (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) لسه مش على السيرفر"
              : "لسه مش مربوط"}
        </p>
        <div className="app__buttons">
          <button className="kk-btn" type="button" onClick={connectGmail} disabled={busy !== null || !status?.google}>
            {busy === "gmail" ? "بيفتح…" : status?.gmail.connected ? "اربط حساب تاني" : "اربط جيميل"}
          </button>
        </div>
      </div>

      {status?.last ? (
        <p className="push__meta">
          آخر رسالة اتبعتت: {status.last.title} · {when(status.last.created_at)} · لـ {status.last.sent} جهاز
        </p>
      ) : null}
    </div>
  );
}
