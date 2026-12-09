import Link from "next/link";

/**
 * The logo. One component, no dependencies: the mark, the type and the Latin
 * line all change here and nowhere else.
 */
export function Wordmark() {
  return (
    <Link href="/" className="wordmark" aria-label="كشكول — الصفحة الرئيسية">
      <span className="wordmark__top">
        <span className="wordmark__mark" aria-hidden="true" />
        <span className="wordmark__ar">كشكول</span>
      </span>
      <span className="wordmark__la">Kashkoul</span>
    </Link>
  );
}
