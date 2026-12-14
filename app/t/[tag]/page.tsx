import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";

import { NoteRow } from "@/components/NoteRow";
import { listByTag, listTags } from "@/lib/entries";
import { SITE_URL } from "@/lib/site";
import { safeDecode, tagSlug } from "@/lib/tags";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ tag: string }> };

/**
 * Every tag that belongs to this URL, and the entries under them.
 *
 * Two tags can normalise to the same slug ("RAG" and "rag"), and that is one
 * page, not two: the entries are merged so neither spelling loses its entries.
 */
async function readTag(param: string) {
  const wanted = tagSlug(safeDecode(param));
  const matches = (await listTags()).filter((t) => tagSlug(t.tag) === wanted);
  const first = matches[0];
  if (!first) return null;

  const lists = await Promise.all(matches.map((t) => listByTag(t.tag)));
  const byId = new Map(lists.flat().map((entry) => [entry.id, entry]));
  const entries = [...byId.values()].sort((a, b) =>
    a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0,
  );

  return { label: first.tag, entries };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tag } = await params;
  const found = await readTag(tag);
  if (!found) {
    return { title: "وسم مش موجود", robots: { index: false, follow: false } };
  }

  const path = `/t/${tagSlug(found.label)}`;
  return {
    title: `#${found.label}`,
    description: `${found.entries.length} مدخلة بوسم #${found.label} في كشكول.`,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      title: `#${found.label}`,
      description: `${found.entries.length} مدخلة بوسم #${found.label} في كشكول.`,
      url: path,
      siteName: "كشكول",
    },
    // A tag with a single entry is that entry page again; the entry should rank,
    // not a list of one. The page stays crawlable so the link is still followed.
    ...(found.entries.length < 2 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function TagPage({ params }: Props) {
  const { tag } = await params;
  const found = await readTag(tag);
  if (!found) notFound();

  const slug = tagSlug(found.label);
  if (safeDecode(tag) !== slug) permanentRedirect(`/t/${slug}`);

  const { label, entries } = found;

  return (
    <>
      <section className="page hero">
        <h1>
          <span dir="ltr">#{label}</span>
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
