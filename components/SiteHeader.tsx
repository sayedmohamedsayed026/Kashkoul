import Link from "next/link";
import { Wordmark } from "./Wordmark";

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="page site-header__row">
        <Wordmark />
        <nav className="site-nav" aria-label="التنقل">
          <Link href="/">المدخلات</Link>
          <Link href="/about">عن الدفتر</Link>
        </nav>
      </div>
    </header>
  );
}
