import type { MetadataRoute } from "next";
import { listPublished, listTags } from "@/lib/entries";
import { SITE_URL } from "@/lib/site";
import { listSolutions } from "@/lib/solutions";
import { tagSlug } from "@/lib/tags";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [entries, solutions, tags] = await Promise.all([
    listPublished(500),
    listSolutions(),
    listTags(),
  ]);
  const newest = (dates: string[]) => dates.sort().at(-1);

  // One URL per tag, counted across every spelling that shares a slug. A tag
  // with a single entry is noindexed (see app/t/[tag]/page.tsx), so it is left
  // out here: the sitemap should only list URLs the site actually wants indexed.
  const tagPages = new Map<string, number>();
  for (const { tag, count } of tags) {
    const slug = tagSlug(tag);
    tagPages.set(slug, (tagPages.get(slug) ?? 0) + count);
  }

  return [
    { url: `${SITE_URL}/`, lastModified: newest(entries.map((e) => e.updatedAt ?? e.publishedAt)) },
    { url: `${SITE_URL}/solutions`, lastModified: newest(solutions.map((s) => s.date)) },
    { url: `${SITE_URL}/about` },
    ...entries.map((e) => ({ url: `${SITE_URL}/n/${encodeURIComponent(e.slug)}`, lastModified: e.updatedAt ?? e.publishedAt })),
    ...solutions.map((s) => ({ url: `${SITE_URL}/solutions/${s.slug}`, lastModified: s.date })),
    ...[...tagPages.entries()]
      .filter(([, count]) => count > 1)
      .map(([slug]) => ({ url: `${SITE_URL}/t/${slug}` })),
  ];
}
