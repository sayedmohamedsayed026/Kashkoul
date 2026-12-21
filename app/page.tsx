import type { Metadata } from "next";

import { AskBox } from "@/components/AskBox";
import { EntrySearch } from "@/components/EntrySearch";
import { NoteRow } from "@/components/NoteRow";
import { listPartsByEntry, listPublished } from "@/lib/entries";
import { hasModel } from "@/lib/ask/model";
import { countTags, resultCount, searchEntries } from "@/lib/search";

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
  searchParams: Promise<{ q?: string; tag?: string }>;
};

export default async function HomePage({ searchParams }: Props) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const tag = (params.tag ?? "").trim();

  const all = await listPublished(500);
  // The words a reader remembers are as often inside a chapter as in the title,
  // so a search reads the parts too. No search, no extra query.
  const parts = q ? await listPartsByEntry(all.map((entry) => entry.id)) : undefined;
  const hits = searchEntries(all, { q, tag }, parts);
  const filtering = Boolean(q || tag);

  return (
    <>
      <section className="page hero">
        <h1>اللي بتعلمه، مكتوب.</h1>
        <p>
          كل حاجة بتتعلمها بتتحوّل لمدخلة واحدة بنفس الشكل: نقاط، مصطلحات، والكود
          لو فيه. مش أرشيف، ده اللي لسه فاكره.
        </p>
        <EntrySearch q={q} tag={tag} tags={countTags(all)} />
      </section>

      <AskBox modelReady={hasModel()} />

      <section className="page" aria-labelledby="entries">
        <div className="section-head">
          <h2 id="entries">{filtering ? "النتايج" : "أحدث المدخلات"}</h2>
          <span className="section-count">{String(hits.length).padStart(2, "0")}</span>
        </div>

        {filtering ? (
          <p className="search__count">
            {resultCount(hits.length)}
            {q ? ` فيها «${q}»` : ""}
            {tag ? ` في #${tag}` : ""}
          </p>
        ) : null}

        {hits.length === 0 ? (
          <p className="empty-note">
            {filtering ? (
              <>
                مفيش مدخلات تطابق {q ? `«${q}»` : ""}
                {q && tag ? " في " : ""}
                {tag ? `#${tag}` : ""}.{" "}
                <a className="kk-link" href="/">
                  شوف كل المدخلات
                </a>
                .
              </>
            ) : (
              "لسه مفيش مدخلات منشورة."
            )}
          </p>
        ) : (
          <ul className="index">
            {hits.map((hit) => (
              <NoteRow key={hit.entry.id} entry={hit.entry} hit={hit.part} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
