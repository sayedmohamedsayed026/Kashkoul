import type { MetadataRoute } from "next";
import { listPublished } from "@/lib/entries";
import { SITE_URL } from "@/lib/site";
import { listSolutions } from "@/lib/solutions";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [entries, solutions] = await Promise.all([listPublished(500), listSolutions()]);
  const newest = (dates: string[]) => dates.sort().at(-1);
  return [
    { url: `${SITE_URL}/`, lastModified: newest(entries.map((e) => e.updatedAt ?? e.publishedAt)) },
    { url: `${SITE_URL}/solutions`, lastModified: newest(solutions.map((s) => s.date)) },
    { url: `${SITE_URL}/about` },
    ...entries.map((e) => ({ url: `${SITE_URL}/n/${encodeURIComponent(e.slug)}`, lastModified: e.updatedAt ?? e.publishedAt })),
    ...solutions.map((s) => ({ url: `${SITE_URL}/solutions/${s.slug}`, lastModified: s.date })),
  ];
}
