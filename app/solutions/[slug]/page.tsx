import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { RelatedLinks } from "@/components/RelatedLinks";
import { EntryProse } from "@/components/EntryProse";
import { hostOf, longDate, shortDate } from "@/lib/format";
import { listPublished } from "@/lib/entries";
import { entriesForSolution } from "@/lib/related";
import { SITE_URL } from "@/lib/site";
import { getSolution } from "@/lib/solutions";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const s = await getSolution(decodeURIComponent(slug));
  if (!s) return { title: "حل مش موجود" };
  const title = `${s.searchTitle} - الحل`;
  const description = s.problem || s.title;
  const url = `/solutions/${s.slug}`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    keywords: s.tags,
    openGraph: { type: "article", locale: "ar_EG", siteName: "كشكول", url, title, description, publishedTime: s.date, tags: s.tags, images: ["/og/home"] },
    twitter: { card: "summary_large_image", title, description, images: ["/og/home"] },
  };
}

export default async function SolutionPage({ params }: Props) {
  const { slug } = await params;
  const s = await getSolution(decodeURIComponent(slug));
  if (!s) notFound();

  const relatedEntries = entriesForSolution(s, await listPublished(500));
  const url = `${SITE_URL}/solutions/${s.slug}`;
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: `${s.searchTitle} - الحل`,
      description: s.problem,
      inLanguage: "ar",
      datePublished: s.date,
      dateModified: s.date,
      keywords: s.tags.join(", "),
      about: s.tags.map((name) => ({ "@type": "Thing", name })),
      mainEntityOfPage: url,
      url,
      author: { "@type": "Person", name: "Sayed Mohamed" },
      publisher: { "@type": "Organization", name: "كشكول", url: SITE_URL },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "كشكول", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "حلول", item: `${SITE_URL}/solutions` },
        { "@type": "ListItem", position: 3, name: s.searchTitle, item: url },
      ],
    },
  ];

  return (
    <article className="page" style={{ paddingBlockStart: "var(--kk-space-8)" }}>
      <JsonLd data={jsonLd} />
      <div className="kk-sheet">
        <div className="kk-margin-col">
          <time className="kk-meta" dateTime={s.date}>
            {shortDate(s.date)}
          </time>
          <div className="tag-row">
            {s.tags.map((t) => (
              <Link key={t} href={`/solutions?tag=${encodeURIComponent(t)}`} className="kk-tag">
                {t}
              </Link>
            ))}
          </div>
        </div>

        <h1 className="entry-title">{s.title}</h1>
        <p className="entry-meta">
          <span>{longDate(s.date)}</span>
          {s.source ? (
            <>
              <span aria-hidden="true">·</span>
              <a className="kk-link" href={s.source} target="_blank" rel="noreferrer noopener">
                {hostOf(s.source)}
              </a>
            </>
          ) : null}
        </p>

        {s.problem ? (
          <div className="kk-ruled entry-body" style={{ marginBlockStart: "var(--kk-space-4)" }}>
            <p>{s.problem}</p>
          </div>
        ) : null}

        {s.error ? (
          <section className="entry-section">
            <h2 className="kk-label">الخطأ</h2>
            <pre className="kk-code" style={{ whiteSpace: "pre" }}>{s.error}</pre>
          </section>
        ) : null}

        {s.cause ? (
          <section className="entry-section">
            <h2 className="kk-label">السبب</h2>
            <div className="prose">
              <EntryProse text={s.cause} />
            </div>
          </section>
        ) : null}

        {s.fix || s.fixCode ? (
          <section className="entry-section">
            <h2 className="kk-label">الحل</h2>
            <div className="prose">
              <EntryProse text={s.fix} />
            </div>
            {s.fixCode ? <pre className="kk-code" style={{ whiteSpace: "pre" }}>{s.fixCode}</pre> : null}
          </section>
        ) : null}

        <RelatedLinks
          title="مدخلات ليها علاقة"
          items={relatedEntries.map((e) => ({ href: `/n/${e.slug}`, label: e.title }))}
        />

        {s.source ? (
          <p className="back-link">
            المصدر:{" "}
            <a className="kk-link" href={s.source} target="_blank" rel="noreferrer noopener">
              {s.source}
            </a>
          </p>
        ) : null}

        <p className="back-link">
          <Link className="kk-link" href="/solutions">
            رجوع لكل الحلول
          </Link>
        </p>
      </div>
    </article>
  );
}
