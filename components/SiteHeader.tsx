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
            <Link href="/add">ضيف فيديو</Link>
            <Link href="/notifications" className="site-nav__icon" aria-label="الإشعارات" title="الإشعارات">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                <path d="M18 8.5a6 6 0 1 0-12 0c0 3.7-1.6 5-2.2 5.5h16.4c-.6-.5-2.2-1.8-2.2-5.5Z" />
                <path d="M10.2 20.5a2.1 2.1 0 0 0 3.6 0" />
              </svg>
            </Link>
            <Link href="/about">عن الدفتر</Link>
          </nav>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
