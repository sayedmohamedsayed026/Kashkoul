import Link from "next/link";

/**
 * The logo. It is deliberately one component with no dependencies:
 * replacing the mark, the type or the Latin line happens only here.
 */
export function Wordmark() {
  return (
    <Link href="/" className="wordmark" aria-label="كشكول — الصفحة الرئيسية">
      <span className="wordmark__top">
        <span className="wordmark__mark" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </span>
        <span className="wordmark__ar">كشكول</span>
      </span>
      <span className="wordmark__la">Kashkoul</span>
    </Link>
  );
}
