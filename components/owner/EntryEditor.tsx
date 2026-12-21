"use client";

import { useState } from "react";
import type { Session } from "@supabase/supabase-js";

import { ownerFetch, type AdminEntry } from "./useOwner";

type Draft = {
  title: string;
  summary: string;
  takeaway: string;
  tags: string;
  points: string;
};

/** The entry's own words: title, summary, the line to remember, tags, points. */
export function EntryEditor({
  session,
  entry,
  onSaved,
  onCancel,
}: {
  session: Session;
  entry: AdminEntry;
  onSaved: (entry: AdminEntry) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Draft>({
    title: entry.title,
    summary: entry.summary,
    takeaway: entry.takeaway,
    tags: entry.tags.join(", "),
    points: entry.points.join("\n"),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof Draft>(key: K, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!draft.title.trim() || !draft.summary.trim() || !draft.takeaway.trim()) {
      setError("العنوان والملخص والخلاصة مطلوبين.");
      return;
    }
    setBusy(true);
    setError(null);
    const response = await ownerFetch(session, {
      method: "PATCH",
      body: JSON.stringify({
        slug: entry.slug,
        title: draft.title,
        summary: draft.summary,
        takeaway: draft.takeaway,
        tags: draft.tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        points: draft.points
          .split("\n")
          .map((point) => point.trim())
          .filter(Boolean),
      }),
    });
    setBusy(false);
    if (!response.ok) {
      setError("مش قادر أحفظ التعديل، جرّب تاني.");
      return;
    }
    const data = (await response.json()) as { entry: AdminEntry };
    onSaved(data.entry);
  }

  return (
    <form className="owner-edit" onSubmit={save}>
      <label className="kk-meta-ar">
        العنوان
        <input className="ask__input" value={draft.title} onChange={(e) => set("title", e.target.value)} />
      </label>
      <label className="kk-meta-ar">
        الملخص
        <textarea
          className="ask__input"
          rows={3}
          value={draft.summary}
          onChange={(e) => set("summary", e.target.value)}
        />
      </label>
      <label className="kk-meta-ar">
        لو رجعت له بعد شهر
        <textarea
          className="ask__input"
          rows={2}
          value={draft.takeaway}
          onChange={(e) => set("takeaway", e.target.value)}
        />
      </label>
      <label className="kk-meta-ar">
        الوسوم (بينهم فاصلة)
        <input
          className="ask__input"
          dir="ltr"
          value={draft.tags}
          onChange={(e) => set("tags", e.target.value)}
        />
      </label>
      <label className="kk-meta-ar">
        النقاط (نقطة في كل سطر)
        <textarea
          className="ask__input"
          rows={5}
          value={draft.points}
          onChange={(e) => set("points", e.target.value)}
        />
      </label>
      {error ? <p className="empty-note">{error}</p> : null}
      <div className="owner-actions">
        <button className="kk-btn kk-btn--primary" type="submit" disabled={busy}>
          {busy ? "بيحفظ…" : "احفظ"}
        </button>
        <button className="kk-btn" type="button" onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </form>
  );
}
