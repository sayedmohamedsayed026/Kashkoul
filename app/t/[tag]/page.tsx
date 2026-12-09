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
      <section className="page hero">
        <h1>
          <span dir="ltr">#{decoded}</span>
        </h1>
        <p>كل المدخلات اللي فيها الوسم ده.</p>
      </section>

      <section className="page" aria-labelledby="tagged">
        <div className="section-head">
          <h2 id="tagged">مدخلات</h2>
          <span className="section-count">{String(entries.length).padStart(2, "0")}</span>
        </div>

        {entries.length === 0 ? (
          <p className="empty-note">
            مفيش مدخلات بالوسم ده.{" "}
            <Link className="kk-link" href="/">
              شوف كل المدخلات
            </Link>
            .
          </p>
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
