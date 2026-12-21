import Link from "next/link";

type TagCount = { tag: string; count: number };

type Props = {
  q: string;
  tag: string;
  tags: TagCount[];
};

/* The most used tags stay on the page; the long tail is one click away. */
const VISIBLE_TAGS = 6;

/** A plain GET form: search and filtering work with no client JavaScript. */
export function EntrySearch({ q, tag, tags }: Props) {
  const query = q ? `q=${encodeURIComponent(q)}` : "";

  const visible = tags.slice(0, VISIBLE_TAGS);
  const active = tags.find((item) => item.tag === tag);
  if (active && !visible.includes(active)) visible.push(active);
  const rest = tags.filter((item) => !visible.includes(item));

  function chip({ tag: name, count }: TagCount) {
    const href = `/?${query ? `${query}&` : ""}tag=${encodeURIComponent(name)}`;
    return (
      <Link
        key={name}
        className={`kk-tag${tag === name ? " kk-tag--on" : ""}`}
        href={href}
      >
        {name}
        <span className="chip-count">{count}</span>
      </Link>
    );
  }

  return (
    <div className="filter">
      <form className="search" action="/" method="get" role="search">
        <input
          className="search__input"
          type="search"
          name="q"
          defaultValue={q}
          placeholder="دوّر على أي كلمة، حتى جوه الفصول"
          aria-label="بحث في المدخلات"
        />
        {tag ? <input type="hidden" name="tag" value={tag} /> : null}
        <button className="kk-btn kk-btn--primary" type="submit">
          بحث
        </button>
      </form>

      <div className="tag-filter">
        <Link
          className={`kk-tag kk-tag--ar${tag ? "" : " kk-tag--on"}`}
          href={query ? `/?${query}` : "/"}
        >
          الكل
        </Link>
        {visible.map(chip)}
      </div>

      {rest.length > 0 ? (
        <details className="tag-more">
          <summary>كل الوسوم ({tags.length})</summary>
          <div className="tag-filter">{rest.map(chip)}</div>
        </details>
      ) : null}
    </div>
  );
}
