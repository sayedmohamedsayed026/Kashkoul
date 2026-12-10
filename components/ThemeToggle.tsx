"use client";

import { useEffect, useState } from "react";

import { DARK_PAPER, LIGHT_PAPER, THEME_STORAGE_KEY } from "@/lib/theme-colors";

type Theme = "dark" | "light";

function currentTheme(): Theme {
  const set = document.documentElement.getAttribute("data-kk-theme");
  return set === "light" ? "light" : "dark";
}

function paint(theme: Theme) {
  document.documentElement.setAttribute("data-kk-theme", theme);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "light" ? LIGHT_PAPER : DARK_PAPER);
}

function SunIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4.1" />
      <path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5l1.5 1.5M17 17l1.5 1.5M18.5 5.5L17 7M7 17l-1.5 1.5" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20.2 14.6A8.6 8.6 0 1 1 9.4 3.8a7 7 0 0 0 10.8 10.8Z" />
    </svg>
  );
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("dark");

  // The inline script in the layout has already set the attribute before paint.
  useEffect(() => setTheme(currentTheme()), []);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    paint(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Private mode: the choice just does not survive the tab.
    }
    setTheme(next);
  }

  const label = theme === "dark" ? "الوضع الفاتح" : "الوضع الغامق";

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={toggle}
      aria-label={`بدّل إلى ${label}`}
      title={`بدّل إلى ${label}`}
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}
