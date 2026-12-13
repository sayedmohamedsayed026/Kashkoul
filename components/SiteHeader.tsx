import Link from "next/link";
import { ThemeToggle } from "./ThemeToggle";
import { Wordmark } from "./Wordmark";

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="page site-header__row">
        <Wordmark />
        <div className="site-header__tools">
          <nav className="site-nav" aria-label="التنقل">
            <Link href="/">المدخلات</Link>
            <Link href="/solutions">حلول</Link>
            <Link href="/notifications">الإشعارات</Link>
            <Link href="/about">عن الدفتر</Link>
          </nav>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
