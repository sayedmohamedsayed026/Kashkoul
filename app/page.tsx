import type { Metadata } from "next";

import { AskBox } from "@/components/AskBox";
import { EntryFilters, EntryPagination } from "@/components/EntryListingControls";
import { EntrySearch } from "@/components/EntrySearch";
import { NoteRow } from "@/components/NoteRow";
import { listPartsByEntry, listPublished } from "@/lib/entries";
import { paginateEntries, readListingParams, type ListingParams } from "@/lib/entry-listing";
import { hasModel } from "@/lib/ask/model";
import { countTags, resultCount, searchEntries } from "@/lib/search";
import { SOURCE_LABELS, SOURCE_TYPES } from "@/lib/types";

export const dynamic = "force-dynamic";

const HOME_TITLE = "كشكول: دفتر تعلّم مفتوح فيه شروحات وحلول أخطاء البرمجة";
const HOME_DESC = "دفتر تعلّم بالمصري: كل حاجة بتعلمها مكتوبة في مدخلة واحدة، ومعاها حلول لأخطاء الشغل زي pnpm و Next.js.";

export const metadata: Metadata = {
  title: { absolute: HOME_TITLE },
  description: HOME_DESC,
  alternates: { canonical: "/" },
  openGraph: { type: "website", locale: "ar_EG", siteName: "كشكول", url: "/", title: HOME_TITLE, description: HOME_DESC, images: ["/og/home"] },
  twitter: { card: "summary_large_image", title: HOME_TITLE, description: HOME_DESC, images: ["/og/home"] },
};

type Props = {
  searchParams: Promise<ListingParams>;
};

export default async function HomePage({ searchParams }: Props) {
  const { filters, requestedPage } = readListingParams(await searchParams);
  const { q, tag, type } = filters;

  const all = await listPublished(500);
  const types = SOURCE_TYPES.filter((name) => type === name || all.some((entry) => entry.sourceType === name));
  const ofType = type ? all.filter((entry) => entry.sourceType === type) : all;
  const candidates = tag ? ofType.filter((entry) => entry.tags.includes(tag)) : ofType;
  // Only look inside chapters on a text search, and only for eligible entries.
  const parts = q ? await listPartsByEntry(candidates.map((entry) => entry.id)) : undefined;
  const hits = searchEntries(candidates, { q }, parts);
  const { page, totalPages, visible } = paginateEntries(hits, requestedPage);
  const filtering = Boolean(q || tag || type);

  return (
    <>
      <section className="page hero">
        <h1>اللي بتعلمه، مكتوب.</h1>
        <p>
          كل حاجة بتتعلمها بتتحوّل لمدخلة واحدة بنفس الشكل: نقاط، مصطلحات، والكود
          لو فيه. مش أرشيف، ده اللي لسه فاكره.
        </p>
        <EntrySearch {...filters} />
      </section>

      <AskBox modelReady={hasModel()} />

      <section className="page" aria-labelledby="entries">
        <div className="section-head">
          <h2 id="entries">{filtering ? "النتايج" : "أحدث المدخلات"}</h2>
          <span className="section-count">{String(hits.length).padStart(2, "0")}</span>
        </div>

        <EntryFilters filters={filters} types={types} tags={countTags(ofType)} />

        {filtering ? (
          <p className="search__count">
            {resultCount(hits.length)}
            {q ? ` فيها «${q}»` : ""}
            {tag ? <> بوسم <bdi>#{tag}</bdi></> : null}
            {type ? ` · ${SOURCE_LABELS[type]}` : ""}
          </p>
        ) : null}

        {hits.length === 0 ? (
          <p className="empty-note">
            {filtering ? (
              <>
                مفيش مدخلات بالبحث أو الفلاتر دي. {" "}
                <a className="kk-link" href="/#entries">
                  شوف كل المدخلات
                </a>
                .
              </>
            ) : (
              "لسه مفيش مدخلات منشورة."
            )}
          </p>
        ) : (
          <>
            <EntryPagination filters={filters} page={page} totalPages={totalPages} />
            <ul className="index">
              {visible.map((hit) => (
                <NoteRow key={hit.entry.id} entry={hit.entry} hit={hit.part} />
              ))}
            </ul>
            <EntryPagination filters={filters} page={page} totalPages={totalPages} bottom />
          </>
        )}
      </section>
    </>
  );
}
