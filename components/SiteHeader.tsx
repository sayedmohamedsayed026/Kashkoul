import Link from "next/link";

import { OwnerLinks } from "./owner/OwnerLinks";
import { MobileMenu, type NavItem } from "./MobileMenu";
import { ThemeToggle } from "./ThemeToggle";
import { Wordmark } from "./Wordmark";

/** One list, two places: the desktop row and the phone panel. */
const NAV: NavItem[] = [
  { href: "/", label: "المدخلات" },
  { href: "/solutions", label: "حلول" },
  { href: "/add", label: "ضيف مدخلة" },
  { href: "/tracker", label: "التراكر" },
  { href: "/about", label: "عن الدفتر" },
];

function BellIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M18 8.5a6 6 0 1 0-12 0c0 3.7-1.6 5-2.2 5.5h16.4c-.6-.5-2.2-1.8-2.2-5.5Z" />
      <path d="M10.2 20.5a2.1 2.1 0 0 0 3.6 0" />
    </svg>
  );
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="page site-header__row">
        <Wordmark />
        <div className="site-header__tools">
          <nav className="site-nav site-nav--desktop" aria-label="التنقل">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
              </Link>
            ))}
            {/* Appears only when the owner is signed in. */}
            <OwnerLinks />
          </nav>

          {/* The two things you press without reading stay in the bar. */}
          <Link
            href="/notifications"
            className="site-nav__icon"
            aria-label="الإشعارات"
            title="الإشعارات"
          >
            <BellIcon />
          </Link>
          <ThemeToggle />
          <MobileMenu items={NAV} />
        </div>
      </div>
    </header>
  );
}
