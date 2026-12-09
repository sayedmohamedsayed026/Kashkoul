import type { Metadata } from "next";
import Link from "next/link";

import { NoteRow } from "@/components/NoteRow";
import { listByTag } from "@/lib/entries";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ tag: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tag } = await params;
  const decoded = decodeURIComponent(tag);
  return { title: `#${decoded}` };
}

export default async function TagPage({ params }: Props) {
  const { tag } = await params;
  const decoded = decodeURIComponent(tag);
  const entries = await listByTag(decoded);

  return (
    <>
      <section className="page">
        <div className="kk-sheet">
          <div className="kk-margin-col">
            <span className="kk-meta">{String(entries.length).padStart(2, "0")}</span>
          </div>
          <div className="writing">
            <h1 className="entry-title">
              <span dir="ltr">#{decoded}</span>
            </h1>
            <p className="kk-meta-ar" style={{ marginBlockStart: "var(--kk-space-2)" }}>
              كل المدخلات اللي فيها الوسم ده.
            </p>
          </div>
        </div>
      </section>

      <section className="page" style={{ marginBlockStart: "var(--kk-space-8)" }}>
        {entries.length === 0 ? (
          <div className="kk-sheet">
            <div className="kk-margin-col" aria-hidden="true" />
            <div className="writing">
              <p className="text-small text-ink-soft">
                مفيش مدخلات بالوسم ده. <Link className="kk-link" href="/">شوف كل المدخلات</Link>.
              </p>
            </div>
          </div>
        ) : (
          <ul className="index">
            {entries.map((entry) => (
              <NoteRow key={entry.id} entry={entry} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
