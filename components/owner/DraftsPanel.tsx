"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { shortDate } from "@/lib/format";
import { EntryEditor } from "./EntryEditor";
import { OwnerSignIn } from "./OwnerSignIn";
import { ownerFetch, useOwner, type AdminEntry } from "./useOwner";

type Data = { drafts: AdminEntry[]; published: AdminEntry[] };

/**
 * Every entry the database has, split into what is still a draft and what is
 * live, with the three things the owner does to one: edit, publish, delete.
 */
export function DraftsPanel() {
  const owner = useOwner();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const session = owner.session;

  const load = useCallback(async () => {
    if (!session) return;
    const response = await ownerFetch(session, { method: "GET" });
    if (!response.ok) {
      setError(response.status === 401 ? "الجلسة انتهت، ادخل تاني." : "مش قادر أجيب القايمة دلوقتي.");
      return;
    }
    setError(null);
    setData((await response.json()) as Data);
  }, [session]);

  useEffect(() => {
    if (session) void load();
    else setData(null);
  }, [session, load]);

  function replace(updated: AdminEntry) {
    setData((current) => {
      if (!current) return current;
      const others = [...current.drafts, ...current.published].filter((row) => row.slug !== updated.slug);
      return {
        drafts: others.filter((row) => row.status === "draft"),
        published: others.filter((row) => row.status === "published"),
      };
    });
    setEditing(null);
  }

  async function publish(row: AdminEntry) {
    if (!session) return;
    setBusy(row.slug);
    setError(null);
    const response = await ownerFetch(session, {
      method: "PATCH",
      body: JSON.stringify({ slug: row.slug, status: "published" }),
    });
    setBusy(null);
    if (!response.ok) {
      setError("مش قادر أنشر، جرّب تاني.");
      return;
    }
    const payload = (await response.json()) as { entry: AdminEntry };
    replace(payload.entry);
  }

  async function remove(row: AdminEntry) {
    if (!session) return;
    if (!window.confirm(`أمسح «${row.title}»؟ مش هينفع أرجّعها.`)) return;
    setBusy(row.slug);
    setError(null);
    const response = await ownerFetch(session, {
      method: "DELETE",
      body: JSON.stringify({ slug: row.slug }),
    });
    setBusy(null);
    if (!response.ok) {
      setError("مش قادر أمسح، جرّب تاني.");
      return;
    }
    setData((current) =>
      current
        ? {
            drafts: current.drafts.filter((item) => item.slug !== row.slug),
            published: current.published.filter((item) => item.slug !== row.slug),
          }
        : current,
    );
  }

  if (!owner.ready) return <p className="empty-note">بفتح…</p>;
  if (!session) return <OwnerSignIn signIn={owner.signIn} />;
  const active = session;

  function row(item: AdminEntry) {
    const isEditing = editing === item.slug;
    return (
      <li key={item.slug} className="draft">
        <div className="draft__head">
          <h3 className="draft__title">
            {item.status === "published" ? <Link href={`/n/${item.slug}`}>{item.title}</Link> : item.title}
          </h3>
          <span className={item.status === "draft" ? "app__state app__state--draft" : "app__state"}>
            {item.status === "draft" ? "مسودة" : "منشورة"}
          </span>
          <span className="kk-meta">{shortDate(item.published_at ?? item.created_at)}</span>
        </div>

        <p className="draft__summary">{item.summary}</p>
        <p className="draft__facts">
          <span className="kk-meta">{item.parts} جزء</span>
          <span className="kk-meta">{item.points.length} نقطة</span>
          {item.tags.length > 0 ? (
            <span className="kk-meta">{item.tags.map((tag) => `#${tag}`).join(" ")}</span>
          ) : null}
        </p>

        {isEditing ? (
          <EntryEditor session={active} entry={item} onSaved={replace} onCancel={() => setEditing(null)} />
        ) : (
          <div className="owner-actions">
            <button className="kk-btn" type="button" onClick={() => setEditing(item.slug)}>
              تعديل
            </button>
            {item.status === "draft" ? (
              <button
                className="kk-btn kk-btn--primary"
                type="button"
                onClick={() => void publish(item)}
                disabled={busy === item.slug}
              >
                {busy === item.slug ? "بينشر…" : "انشر"}
              </button>
            ) : null}
            <button
              className="kk-btn"
              type="button"
              onClick={() => void remove(item)}
              disabled={busy === item.slug}
            >
              امسح
            </button>
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="drafts">
      <div className="tracker__bar">
        <span className="kk-meta">{owner.email}</span>
        <button className="kk-btn" type="button" onClick={() => void owner.signOut()}>
          خروج
        </button>
      </div>

      {error ? <p className="empty-note">{error}</p> : null}
      {!data ? <p className="empty-note">بجيب القايمة…</p> : null}

      {data ? (
        <>
          <h3 className="drafts__head">
            مسودات <span className="section-count">{String(data.drafts.length).padStart(2, "0")}</span>
          </h3>
          {data.drafts.length === 0 ? (
            <p className="empty-note">مفيش مسودات. أي حاجة بوكس الأسئلة بيحفظها كمسودة بتظهر هنا.</p>
          ) : (
            <ul className="drafts__list">{data.drafts.map(row)}</ul>
          )}

          <h3 className="drafts__head">
            منشورة <span className="section-count">{String(data.published.length).padStart(2, "0")}</span>
          </h3>
          <ul className="drafts__list">{data.published.map(row)}</ul>
        </>
      ) : null}
    </div>
  );
}
