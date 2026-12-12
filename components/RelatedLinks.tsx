import Link from "next/link";

export function RelatedLinks({ title, items }: { title: string; items: { href: string; label: string }[] }) {
  if (items.length === 0) return null;
  return (
    <section className="entry-section">
      <h2 className="kk-label">{title}</h2>
      <ul className="points">
        {items.map((item) => (
          <li key={item.href}>
            <Link className="kk-link" href={item.href}>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
