"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type NavItem = { href: string; label: string };

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d={open ? "M6 6l12 12" : "M4 8.5h16"} />
        <path d={open ? "M18 6L6 18" : "M4 15.5h11"} />
      </g>
    </svg>
  );
}

/**
 * The phone menu: the same links, folded behind one button.
 *
 * The bar keeps the bell and the theme switch, because those are things you
 * press without reading anything. The words live here instead, in a panel that
 * comes in from the reading side of the page.
 */
export function MobileMenu({ items }: { items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);

    // The page behind must not scroll while the panel is over it.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Put the caret on the first link, so the panel can be used with a keyboard.
    const first = panel.current?.querySelector<HTMLElement>("a");
    first?.focus();

    // Widening past the breakpoint brings the row back; the panel must not
    // linger open behind a button that is no longer there.
    const onResize = () => {
      if (window.innerWidth > 780) setOpen(false);
    };
    window.addEventListener("resize", onResize);

    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      document.body.style.overflow = previous;
    };
  }, [open]);

  function close() {
    setOpen(false);
    // The bar button is hidden while the panel is up, so it is only focusable
    // again after this render has taken the hiding class off.
    requestAnimationFrame(() => button.current?.focus());
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`menu-btn${open ? " menu-btn--open" : ""}`}
        aria-expanded={open}
        aria-controls="kk-menu"
        aria-label={open ? "اقفل القائمة" : "افتح القائمة"}
        onClick={() => setOpen((value) => !value)}
      >
        <MenuIcon open={open} />
      </button>

      <div className={`menu${open ? " menu--open" : ""}`} id="kk-menu" aria-hidden={!open}>
        <button
          type="button"
          className="menu__scrim"
          tabIndex={-1}
          aria-label="اقفل القائمة"
          onClick={close}
        />
        <div className="menu__panel" ref={panel} role="dialog" aria-modal="true" aria-label="التنقل">
          <div className="menu__head">
            <span className="menu__label">التنقل</span>
            <button type="button" className="menu__close" aria-label="اقفل القائمة" onClick={close}>
              <MenuIcon open />
            </button>
          </div>

          <nav aria-label="التنقل">
            <ul className="menu__list">
              {items.map((item, index) => (
                <li key={item.href}>
                  <Link href={item.href} onClick={close} tabIndex={open ? 0 : -1}>
                    <span className="menu__num">{String(index + 1).padStart(2, "0")}</span>
                    <span className="menu__text">{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <p className="menu__foot">كشكول — دفتر تعلّم</p>
        </div>
      </div>
    </>
  );
}
