import Link from "next/link";

export function TagRow({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <div className="tag-row">
      {tags.map((tag) => (
        <Link key={tag} href={`/t/${encodeURIComponent(tag)}`} className="kk-tag">
          {tag}
        </Link>
      ))}
    </div>
  );
}
