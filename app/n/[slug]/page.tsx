import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { TagRow } from "@/components/TagRow";
import { getEntry } from "@/lib/entries";
import { hostOf, longDate, shortDate } from "@/lib/format";
import { SOURCE_LABELS } from "@/lib/types";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entry = await getEntry(decodeURIComponent(slug));
  if (!entry) return { title: "مدخلة مش موجودة" };
  return {
    title: entry.title,
    description: entry.summary.slice(0, 160),
  };
}

export default async function EntryPage({ params }: Props) {
  const { slug } = await params;
  const entry = await getEntry(decodeURIComponent(slug));
  if (!entry) notFound();

  return (
    <article className="page" style={{ paddingBlockStart: "var(--kk-space-8)" }}>
      <div className="kk-sheet">
        <div className="kk-margin-col">
          <time className="kk-meta" dateTime={entry.publishedAt}>
            {shortDate(entry.publishedAt)}
          </time>
          <TagRow tags={entry.tags} />
        </div>

        <h1 className="entry-title">{entry.title}</h1>

        <p className="entry-meta">
          <span>{longDate(entry.publishedAt)}</span>
          <span aria-hidden="true">·</span>
          <span>{SOURCE_LABELS[entry.sourceType]}</span>
          {entry.sourceUrl ? (
            <>
              <span aria-hidden="true">·</span>
              <a className="kk-link" href={entry.sourceUrl} target="_blank" rel="noreferrer noopener">
                {hostOf(entry.sourceUrl)}
              </a>
            </>
          ) : null}
        </p>

        <div className="kk-ruled entry-body" style={{ marginBlockStart: "var(--kk-space-4)" }}>
          <p>{entry.summary}</p>

          {entry.points.length > 0 ? (
            <>
              <h2 className="kk-label">نقاط</h2>
              <ul className="points">
                {entry.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </>
          ) : null}
        </div>

        {entry.terms.length > 0 ? (
          <section className="entry-section">
            <h2 className="kk-label">مصطلحات</h2>
            <div className="kk-block">
              <dl className="terms">
                {entry.terms.map((item) => (
                  <div key={item.term}>
                    <dt>{item.term}</dt>
                    <dd>{item.meaning}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>
        ) : null}

        {entry.code ? (
          <section className="entry-section">
            <h2 className="kk-label">كود</h2>
            <pre className="kk-code">{entry.code}</pre>
          </section>
        ) : null}

        <div className="review-wrap">
          <p className="kk-review">
            <span className="kk-review-label" aria-hidden="true" />
            <span className="review-text">لو رجعت له بعد شهر: </span>
            {entry.takeaway}
          </p>
        </div>

        <p className="back-link">
          <Link className="kk-link" href="/">
            رجوع لكل المدخلات
          </Link>
        </p>
      </div>
    </article>
  );
}
