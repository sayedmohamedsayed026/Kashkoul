"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { EntryEditor } from "./EntryEditor";
import { ownerFetch, useOwner, type AdminEntry } from "./useOwner";

/**
 * The owner's buttons on an entry page.
 *
 * A reader never sees this: no session, no markup — the page is the page it
 * always was.
 */
export function EntryAdmin({ entry }: { entry: AdminEntry }) {
  const owner = useOwner();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = owner.session;

  if (!owner.ready || !session) return null;

  async function remove() {
    if (!session) return;
    if (!window.confirm(`أمسح «${entry.title}»؟ مش هينفع أرجّعها.`)) return;
    setBusy(true);
    setError(null);
    const response = await ownerFetch(session, {
      method: "DELETE",
      body: JSON.stringify({ slug: entry.slug }),
    });
    setBusy(false);
    if (!response.ok) {
      setError("مش قادر أمسح، جرّب تاني.");
      return;
    }
    router.push("/drafts");
    router.refresh();
  }

  async function publish() {
    if (!session) return;
    setBusy(true);
    setError(null);
    const response = await ownerFetch(session, {
      method: "PATCH",
      body: JSON.stringify({ slug: entry.slug, status: "published" }),
    });
    setBusy(false);
    if (!response.ok) {
      setError("مش قادر أنشر، جرّب تاني.");
      return;
    }
    router.refresh();
  }

  return (
    <>
      <div className="owner-bar">
        <span className="owner-bar__label">صاحب الدفتر</span>
        <button className="kk-btn" type="button" onClick={() => setEditing(!editing)}>
          {editing ? "إلغاء التعديل" : "تعديل"}
        </button>
        {entry.status === "draft" ? (
          <button
            className="kk-btn kk-btn--primary"
            type="button"
            onClick={() => void publish()}
            disabled={busy}
          >
            انشر
          </button>
        ) : null}
        <button className="kk-btn" type="button" onClick={() => void remove()} disabled={busy}>
          امسح
        </button>
      </div>
      {error ? <p className="empty-note">{error}</p> : null}
      {editing ? (
        <EntryEditor
          session={session}
          entry={entry}
          onSaved={() => {
            setEditing(false);
            router.refresh();
          }}
          onCancel={() => setEditing(false)}
        />
      ) : null}
    </>
  );
}
