import Link from "next/link";

import { tagSlug } from "@/lib/tags";

export function TagRow({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <div className="tag-row">
      {tags.map((tag) => (
        <Link key={tag} href={`/t/${tagSlug(tag)}`} className="kk-tag">
          {tag}
        </Link>
      ))}
    </div>
  );
}
