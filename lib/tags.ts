/** One URL per tag.
 *
 *  Tags are written the way a person writes them ("AI Engineering", "CI/CD",
 *  "RAG"), so the raw tag cannot be the URL: "AI Engineering" needs a space
 *  encoded, "CI/CD" needs a slash encoded, and "RAG" and "rag" would be two
 *  URLs for one idea. The slug is lowercase, hyphens instead of spaces and
 *  slashes, and nothing left that has to be percent-encoded.
 */
export function tagSlug(tag: string): string {
  const slug = tag
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  // A tag with no latin letters or digits (an Arabic tag, say) still needs one
  // stable URL that survives a round trip through the router.
  return slug || `x-${Buffer.from(tag, "utf8").toString("hex")}`;
}

/** Route params can arrive already decoded or still percent-encoded. Decoding
 *  twice throws on a tag that contains a literal %, so this never throws. */
export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
