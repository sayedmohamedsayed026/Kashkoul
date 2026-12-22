import { SOURCE_TYPES, type SourceType } from "./types";

export const ENTRIES_PER_PAGE = 15;

export type ListingFilters = { q: string; tag: string; type: SourceType | "" };
export type ListingParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] ?? "" : value ?? "").trim();
}

export function readListingParams(params: ListingParams) {
  const type = first(params.type);
  const page = first(params.page);
  const filters: ListingFilters = {
    q: first(params.q),
    tag: first(params.tag),
    type: SOURCE_TYPES.find((source) => source === type) ?? "",
  };
  return { filters, requestedPage: /^\d+$/.test(page) ? Math.max(1, Number(page)) : 1 };
}

export function listingHref({ q, tag, type }: ListingFilters, page = 1) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (type) params.set("type", type);
  if (tag) params.set("tag", tag);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/${query ? `?${query}` : ""}#entries`;
}

export function paginateEntries<T>(hits: T[], requestedPage: number) {
  const totalPages = Math.max(1, Math.ceil(hits.length / ENTRIES_PER_PAGE));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * ENTRIES_PER_PAGE;
  return { page, totalPages, visible: hits.slice(offset, offset + ENTRIES_PER_PAGE) };
}
