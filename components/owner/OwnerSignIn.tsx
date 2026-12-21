"use client";

import { useState } from "react";

/** The tracker's sign-in, in one card: one address owns this notebook. */
export function OwnerSignIn({
  signIn,
}: {
  signIn: (email: string, password: string) => Promise<string | null>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!email.includes("@")) {
      setError("اكتب إيميلك كامل.");
      return;
    }
    setBusy(true);
    setError(null);
    const message = await signIn(email, password);
    setBusy(false);
    if (message) setError(message);
  }

  return (
    <div className="tracker__gate">
      <form className="tracker__gate-form" onSubmit={submit}>
        <p className="tracker__gate-note">
          الصفحة دي لصاحب الدفتر بس. ادخل بنفس إيميل وباسورد التراكر.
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
          autoComplete="current-password"
          aria-label="الباسورد"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="••••••••"
        />
        <button className="kk-btn kk-btn--primary" type="submit" disabled={busy}>
          {busy ? "لحظة…" : "دخول"}
        </button>
      </form>
      {error ? <p className="empty-note">{error}</p> : null}
    </div>
  );
}
