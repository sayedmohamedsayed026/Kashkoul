import Link from "next/link";
import type { ReactNode } from "react";

import { listingHref, type ListingFilters } from "@/lib/entry-listing";
import { SOURCE_LABELS, type SourceType } from "@/lib/types";

type TagCount = { tag: string; count: number };
const VISIBLE_TAGS = 6;

function FilterLink({ children, href, active, arabic = false }: {
  children: ReactNode;
  href: string;
  active: boolean;
  arabic?: boolean;
}) {
  return (
    <Link
      className={`kk-tag${arabic ? " kk-tag--ar" : ""}${active ? " kk-tag--on" : ""}`}
      href={href}
      prefetch={false}
      aria-current={active ? "true" : undefined}
    >
      {children}
    </Link>
  );
}

export function EntryFilters({ filters, tags, types }: {
  filters: ListingFilters;
  tags: TagCount[];
  types: SourceType[];
}) {
  const { tag, type } = filters;
  const popular = tags.slice(0, VISIBLE_TAGS);
  const active = tags.find((item) => item.tag === tag);
  const visible = active && !popular.includes(active)
    ? [...popular.slice(0, VISIBLE_TAGS - 1), active]
    : popular;
  const rest = tags.filter((item) => !visible.includes(item));

  function tagChip(name: string, count?: number) {
    return (
      <FilterLink key={name} href={listingHref({ ...filters, tag: name })} active={tag === name}>
        <bdi>{name}</bdi>
        {count !== undefined ? <span className="chip-count">{count}</span> : null}
      </FilterLink>
    );
  }

  return (
    <div className="listing-filters">
      {types.length > 1 || type ? (
        <nav className="listing-filters__facet" aria-label="فلتر حسب النوع">
          <span className="listing-filters__label">النوع</span>
          <div className="tag-filter">
            <FilterLink href={listingHref({ ...filters, type: "" })} active={!type} arabic>
              كل الأنواع
            </FilterLink>
            {types.map((name) => (
              <FilterLink key={name} href={listingHref({ ...filters, type: name })} active={type === name} arabic>
                {SOURCE_LABELS[name]}
              </FilterLink>
            ))}
          </div>
        </nav>
      ) : null}

      {tags.length > 0 || tag ? (
        <nav className="listing-filters__facet" aria-label="فلتر حسب الوسم">
          <span className="listing-filters__label">الوسم</span>
          <div>
            <div className="tag-filter">
              <FilterLink href={listingHref({ ...filters, tag: "" })} active={!tag} arabic>
                كل الوسوم
              </FilterLink>
              {visible.map(({ tag: name, count }) => tagChip(name, count))}
              {tag && !active ? tagChip(tag) : null}
            </div>
            {rest.length > 0 ? (
              <details className="tag-more">
                <summary>وسوم أكتر ({rest.length})</summary>
                <div className="tag-filter">{rest.map(({ tag: name, count }) => tagChip(name, count))}</div>
              </details>
            ) : null}
          </div>
        </nav>
      ) : null}
    </div>
  );
}

export function EntryPagination({ filters, page, totalPages, bottom = false }: {
  filters: ListingFilters;
  page: number;
  totalPages: number;
  bottom?: boolean;
}) {
  if (totalPages <= 1) return null;

  return (
    <nav
      className={`entry-pagination${bottom ? " entry-pagination--bottom" : ""}`}
      aria-label={bottom ? "صفحات المدخلات، بعد النتايج" : "صفحات المدخلات، قبل النتايج"}
    >
      {page > 1 ? (
        <Link className="kk-btn" href={listingHref(filters, page - 1)} prefetch={false} rel="prev">
          <span aria-hidden="true">→</span> السابق
        </Link>
      ) : <span className="kk-btn entry-pagination__disabled">→ السابق</span>}
      <span className="entry-pagination__position" aria-current="page">صفحة {page} من {totalPages}</span>
      {page < totalPages ? (
        <Link className="kk-btn" href={listingHref(filters, page + 1)} prefetch={false} rel="next">
          التالي <span aria-hidden="true">←</span>
        </Link>
      ) : <span className="kk-btn entry-pagination__disabled">التالي ←</span>}
    </nav>
  );
}
