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
    <article className="page">
      <div className="kk-sheet">
        <div className="kk-margin-col">
          <time className="kk-meta" dateTime={entry.publishedAt}>
            {shortDate(entry.publishedAt)}
          </time>
          <TagRow tags={entry.tags} />
          <p className="kk-meta" style={{ marginBlockStart: "var(--kk-space-4)" }}>
            {entry.sourceType}
          </p>
        </div>

        <div className="writing">
          <h1 className="entry-title">{entry.title}</h1>

          <p
            className="kk-meta-ar"
            style={{ marginBlockStart: "var(--kk-space-3)", display: "flex", flexWrap: "wrap", gap: "var(--kk-space-2)" }}
          >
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

          <div className="kk-ruled" style={{ marginBlockStart: "var(--kk-space-7)" }}>
            <p>{entry.summary}</p>

            {entry.points.length > 0 ? (
              <>
                <h2 className="kk-label" style={{ marginBlockStart: "var(--kk-leading)" }}>
                  نقاط
                </h2>
                <ul className="points">
                  {entry.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </>
            ) : null}

            {entry.terms.length > 0 ? (
              <>
                <h2 className="kk-label" style={{ marginBlockStart: "var(--kk-leading)" }}>
                  مصطلحات
                </h2>
                <dl className="terms">
                  {entry.terms.map((item) => (
                    <div key={item.term}>
                      <dt>{item.term}</dt>
                      <dd>{item.meaning}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : null}
          </div>

          {entry.code ? (
            <div className="code-wrap">
              <h2 className="kk-label">كود</h2>
              <pre className="kk-block">{entry.code}</pre>
            </div>
          ) : null}

          <div className="review-wrap">
            <p className="kk-review">
              <span className="review-label">لو رجعت له بعد شهر: </span>
              {entry.takeaway}
            </p>
          </div>

          <p style={{ marginBlockStart: "var(--kk-space-8)" }}>
            <Link className="kk-link text-small" href="/">
              رجوع لكل المدخلات
            </Link>
          </p>
        </div>
      </div>
    </article>
  );
}
