import Link from "next/link";
import { shortDate } from "@/lib/format";
import type { Entry } from "@/lib/types";
import { TagRow } from "./TagRow";

/** One line of the index: date and tags in the margin, the note on the ruled page. */
export function NoteRow({ entry }: { entry: Entry }) {
  return (
    <li>
      <div className="kk-sheet">
        <div className="kk-margin-col">
          <time className="kk-meta" dateTime={entry.publishedAt}>
            {shortDate(entry.publishedAt)}
          </time>
          <TagRow tags={entry.tags} />
        </div>
        <div className="writing">
          <h2 className="entry-title">
            <Link href={`/n/${entry.slug}`}>{entry.title}</Link>
          </h2>
          <p className="kk-ruled mt-3">{entry.summary}</p>
          <p className="kk-review">
            <span className="review-label">لو رجعت له بعد شهر: </span>
            {entry.takeaway}
          </p>
        </div>
      </div>
    </li>
  );
}
