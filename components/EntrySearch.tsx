import type { ListingFilters } from "@/lib/entry-listing";

/** A plain GET form keeps the tabs, and starts a fresh search on page one. */
export function EntrySearch({ q, tag, type }: ListingFilters) {
  return (
    <div className="filter">
      <form className="search" action="/#entries" method="get" role="search">
        <input
          key={q}
          className="search__input"
          type="search"
          name="q"
          defaultValue={q}
          placeholder="دوّر على أي كلمة، حتى جوه الفصول"
          aria-label="بحث في المدخلات"
        />
        {tag ? <input type="hidden" name="tag" value={tag} /> : null}
        {type ? <input type="hidden" name="type" value={type} /> : null}
        <button className="kk-btn kk-btn--primary" type="submit">
          بحث
        </button>
      </form>
    </div>
  );
}
