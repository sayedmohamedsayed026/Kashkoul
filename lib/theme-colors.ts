/**
 * The few colours that cannot read a CSS variable: the web app manifest, the
 * theme-color meta tag and the browser chrome. They mirror --kk-paper in
 * styles/kashkoul-tokens.css. Change them together.
 */
export const DARK_PAPER = "#2C2B2B";
export const LIGHT_PAPER = "#F6F4F2";
export const ACCENT = "#BB405C";

export const THEME_STORAGE_KEY = "kashkoul-theme";

/* The Open Graph card is drawn in a PNG, so it cannot read a CSS variable
   either. These mirror the dark tokens. */
export const OG = {
  paper: "#18181B",
  ink: "#F5F2F0",
  inkSoft: "#A8A3A0",
  accent: "#BB405C",
  rule: "rgba(255,255,255,0.12)",
};
