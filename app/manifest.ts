import type { MetadataRoute } from "next";

import { ACCENT, DARK_PAPER } from "@/lib/theme-colors";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "كشكول — دفتر تعلّم",
    short_name: "كشكول",
    description:
      "دفتر تعلّم مفتوح: كل حاجة بتعلمها بتتكتب هنا بالشكل اللي أرجعله بعد شهر وأفتكرها بيه.",
    lang: "ar",
    dir: "rtl",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: DARK_PAPER,
    theme_color: DARK_PAPER,
    categories: ["education", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
