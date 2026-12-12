import type { Metadata } from "next";
import Link from "next/link";

import { SolutionsAsk } from "@/components/SolutionsAsk";
import { shortDate } from "@/lib/format";
import { listSolutions } from "@/lib/solutions";

export const dynamic = "force-dynamic";
const LIST_TITLE = "حلول أخطاء البرمجة: الخطأ زي ما ظهر، السبب، والحل";
const LIST_DESC = "مشاكل واجهتها في الشغل مع pnpm و Next.js وغيرهم، كل واحدة مكتوبة بالخطأ الأصلي والسبب والخطوات اللي حلّتها.";
export const metadata: Metadata = {
  title: { absolute: `${LIST_TITLE} — كشكول` },
  description: LIST_DESC,
  alternates: { canonical: "/solutions" },
  openGraph: { type: "website", locale: "ar_EG", siteName: "كشكول", url: "/solutions", title: LIST_TITLE, description: LIST_DESC, images: ["/og/home"] },
  twitter: { card: "summary_large_image", title: LIST_TITLE, description: LIST_DESC, images: ["/og/home"] },
};

type Props = { searchParams: Promise<{ q?: string; tag?: string }> };

export default async function SolutionsPage({ searchParams }: Props) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const tag = (params.tag ?? "").trim();

  const all = await listSolutions();
  const counts = new Map<string, number>();
  for (const s of all) for (const t of s.tags) counts.set(t, (counts.get(t) ?? 0) + 1);

  const needle = q.toLowerCase();
  const results = all.filter(
    (s) =>
      (!tag || s.tags.includes(tag)) &&
      (!needle || `${s.title} ${s.problem} ${s.error} ${s.tags.join(" ")}`.toLowerCase().includes(needle)),
  );
  const filtering = Boolean(q || tag);
  const qs = q ? `q=${encodeURIComponent(q)}&` : "";

  return (
    <>
      <section className="page hero">
        <h1>مشاكل وحلولها.</h1>
        <p>أي مشكلة تقابلني في الشغل بتتكتب هنا: الخطأ زي ما ظهر، السبب، والحل.</p>
        <div className="filter">
          <form className="search" action="/solutions" method="get" role="search">
            <input
              className="search__input"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="دوّر على خطأ أو تاج"
              aria-label="بحث في الحلول"
            />
            {tag ? <input type="hidden" name="tag" value={tag} /> : null}
            <button className="kk-btn kk-btn--primary" type="submit">
              بحث
            </button>
          </form>
          <div className="tag-filter">
            <Link className={`kk-tag kk-tag--ar${tag ? "" : " kk-tag--on"}`} href={q ? `/solutions?q=${encodeURIComponent(q)}` : "/solutions"}>
              الكل
            </Link>
            {[...counts.entries()].map(([name, count]) => (
              <Link
                key={name}
                className={`kk-tag${tag === name ? " kk-tag--on" : ""}`}
                href={`/solutions?${qs}tag=${encodeURIComponent(name)}`}
              >
                {name}
                <span className="chip-count">{count}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <SolutionsAsk />

      <section className="page" aria-labelledby="solutions">
        <div className="section-head">
          <h2 id="solutions">{filtering ? "النتايج" : "أحدث الحلول"}</h2>
          <span className="section-count">{String(results.length).padStart(2, "0")}</span>
        </div>

        {results.length === 0 ? (
          <p className="empty-note">
            {filtering ? "مفيش حلول تطابق البحث." : "لسه مفيش حلول مكتوبة."}{" "}
            {filtering ? (
              <Link className="kk-link" href="/solutions">
                شوف كل الحلول
              </Link>
            ) : null}
          </p>
        ) : (
          <ul className="index">
            {results.map((s) => (
              <li key={s.slug}>
                <article className="kk-sheet">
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
                  <h2 className="entry-title">
                    <Link href={`/solutions/${s.slug}`}>{s.title}</Link>
                  </h2>
                  {s.problem ? (
                    <div className="kk-ruled">
                      <p className="summary">{s.problem}</p>
                    </div>
                  ) : null}
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
