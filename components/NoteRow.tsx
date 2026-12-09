import Link from "next/link";
import { shortDate } from "@/lib/format";
import type { Entry } from "@/lib/types";
import { TagRow } from "./TagRow";

/** One card of the index: meta row, title, summary, the line to remember. */
export function NoteRow({ entry }: { entry: Entry }) {
  return (
    <li>
      <article className="kk-sheet">
        <div className="kk-margin-col">
          <time className="kk-meta" dateTime={entry.publishedAt}>
            {shortDate(entry.publishedAt)}
          </time>
          <TagRow tags={entry.tags} />
        </div>

        <h2 className="entry-title">
          <Link href={`/n/${entry.slug}`}>{entry.title}</Link>
        </h2>

        <div className="kk-ruled">
          <p className="summary">{entry.summary}</p>
        </div>

        <p className="kk-review">
          <span className="kk-review-label" aria-hidden="true" />
          <span className="review-text">لو رجعت له بعد شهر: </span>
          {entry.takeaway}
        </p>
      </article>
    </li>
  );
}
