/** The canonical origin. Scrapers need an absolute image URL, so this is the one
 *  host the site is known by; the older Vercel hostname is not used for shares. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://kashkouly.vercel.app").replace(/\/+$/, "");

export const SITE_NAME = "كشكول";

export const OG_SIZE = { width: 1200, height: 630 };
