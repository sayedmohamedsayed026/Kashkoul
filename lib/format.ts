const CAIRO = "Africa/Cairo";

/** 09.12.2026 — the mono date the identity sheet uses. */
export function shortDate(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: CAIRO,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
  return parts.replace(/\//g, ".");
}

/** 9 ديسمبر 2026 — for the entry page heading line. */
export function longDate(iso: string): string {
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    timeZone: CAIRO,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(iso));
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}
