import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { EntryAdmin } from "@/components/owner/EntryAdmin";
import { RelatedLinks } from "@/components/RelatedLinks";
import { TagRow } from "@/components/TagRow";
import { EntryOutline } from "@/components/EntryOutline";
import { EntryProse } from "@/components/EntryProse";
import { getEntryBundle } from "@/lib/entries";
import { hostOf, longDate, shortDate } from "@/lib/format";
import { solutionsForEntry } from "@/lib/related";
import { OG_SIZE, SITE_URL } from "@/lib/site";
import { listSolutions } from "@/lib/solutions";
import { SOURCE_LABELS } from "@/lib/types";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const entry = (await getEntryBundle(decodeURIComponent(slug)))?.entry;
  if (!entry) return { title: "مدخلة مش موجودة" };

  const description =
    entry.summary.length > 160
      ? `${entry.summary.slice(0, 155).replace(/\s+\S*$/, "")}…`
      : entry.summary;
  const image = {
    url: `/og/${encodeURIComponent(entry.slug)}`,
    width: OG_SIZE.width,
    height: OG_SIZE.height,
    alt: entry.title,
  };

  return {
    title: entry.title,
    description,
    alternates: { canonical: `/n/${entry.slug}` },
    openGraph: {
      type: "article",
      title: entry.title,
      description,
      url: `/n/${entry.slug}`,
      siteName: "كشكول",
      publishedTime: entry.publishedAt,
      tags: entry.tags,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: entry.title,
      description,
      images: [image.url],
    },
  };
}

export default async function EntryPage({ params }: Props) {
  const { slug } = await params;
  const bundle = await getEntryBundle(decodeURIComponent(slug));
  if (!bundle) notFound();
  const { entry, outline } = bundle;
  const hasParts = outline.lessons.length > 0;
  const relatedSolutions = solutionsForEntry(entry, await listSolutions());
  const url = `${SITE_URL}/n/${entry.slug}`;
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: entry.title,
      description: entry.summary,
      inLanguage: "ar",
      datePublished: entry.publishedAt,
      dateModified: entry.updatedAt,
      keywords: entry.tags.join(", "),
      mainEntityOfPage: url,
      url,
      image: `${SITE_URL}/og/${encodeURIComponent(entry.slug)}`,
      author: { "@type": "Person", name: "Sayed Mohamed" },
      publisher: { "@type": "Organization", name: "كشكول", url: SITE_URL },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "كشكول", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: entry.title, item: url },
      ],
    },
  ];

  return (
    <article className="page" style={{ paddingBlockStart: "var(--kk-space-8)" }}>
      <JsonLd data={jsonLd} />
      {/* Only the owner sees this: a reader gets the page exactly as it was. */}
      <EntryAdmin
        entry={{
          id: entry.id,
          slug: entry.slug,
          title: entry.title,
          summary: entry.summary,
          takeaway: entry.takeaway,
          tags: entry.tags,
          points: entry.points,
          status: "published",
          published_at: entry.publishedAt,
          created_at: entry.publishedAt,
          parts: outline.lessonCount + outline.topicCount + outline.subtopicCount,
        }}
      />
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

        {hasParts ? (
          <>
            <EntryOutline outline={outline} />

            <div className="lessons">
              {outline.lessons.map((lesson, index) => {
                const next = outline.lessons[index + 1];
                return (
                  <details
                    className="lesson"
                    id={lesson.slug}
                    data-node
                    key={lesson.slug}
                    open={index === 0}
                    {...{ name: "kk-chapter" }}
                  >
                    <summary className="lesson__summary">
                      <span className="lesson__num">الفصل {index + 1}</span>
                      <span className="lesson__title">{lesson.title}</span>
                      <span className="lesson__meta">{lesson.topics.length} مواضيع</span>
                    </summary>

                    <div className="lesson__body">
                      {lesson.topics.length > 0 ? (
                        <nav className="lesson__toc" aria-label="مواضيع الفصل">
                          {lesson.topics.map((topic, topicIndex) => (
                            <a key={topic.slug} href={`#${encodeURIComponent(topic.slug)}`}>
                              <span className="lesson__toc-num">
                                {index + 1}.{topicIndex + 1}
                              </span>
                              {topic.title}
                            </a>
                          ))}
                        </nav>
                      ) : null}

                      <div className="prose">
                        <EntryProse text={lesson.body} />
                        {lesson.points.length > 0 ? (
                          <ul className="points">
                            {lesson.points.map((point, pointIndex) => (
                              <li key={`l${index}-${pointIndex}`}>{point}</li>
                            ))}
                          </ul>
                        ) : null}
                        {lesson.code ? <pre className="kk-code">{lesson.code}</pre> : null}
                      </div>

                      {lesson.topics.map((topic, topicIndex) => (
                        <section className="topic" id={topic.slug} data-node key={topic.slug}>
                          <h3 className="topic__title">
                            <span className="topic__num">
                              {index + 1}.{topicIndex + 1}
                            </span>
                            {topic.title}
                          </h3>

                          <div className="prose">
                            <EntryProse text={topic.body} />
                            {topic.points.length > 0 ? (
                              <ul className="points">
                                {topic.points.map((point, pointIndex) => (
                                  <li key={`t${index}-${topicIndex}-${pointIndex}`}>{point}</li>
                                ))}
                              </ul>
                            ) : null}
                            {topic.code ? <pre className="kk-code">{topic.code}</pre> : null}
                          </div>

                          {topic.subtopics.map((sub) => (
                            <section className="subtopic" id={sub.slug} data-node key={sub.slug}>
                              <h4 className="subtopic__title">{sub.title}</h4>
                              <div className="prose">
                                <EntryProse text={sub.body} />
                                {sub.points.length > 0 ? (
                                  <ul className="points">
                                    {sub.points.map((point, pointIndex) => (
                                      <li key={`s${sub.slug}-${pointIndex}`}>{point}</li>
                                    ))}
                                  </ul>
                                ) : null}
                                {sub.code ? <pre className="kk-code">{sub.code}</pre> : null}
                              </div>
                            </section>
                          ))}
                        </section>
                      ))}

                      <footer className="lesson__end">
                        <span className="lesson__end-label">نهاية الفصل {index + 1}</span>
                        {next ? (
                          <a className="lesson__next" href={`#${encodeURIComponent(next.slug)}`}>
                            اللي بعده: {next.title}
                          </a>
                        ) : (
                          <span className="lesson__end-label">آخر فصل</span>
                        )}
                      </footer>
                    </div>
                  </details>
                );
              })}
            </div>
          </>
        ) : null}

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

        <RelatedLinks
          title="حلول ليها علاقة"
          items={relatedSolutions.map((x) => ({ href: `/solutions/${x.slug}`, label: x.title }))}
        />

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
