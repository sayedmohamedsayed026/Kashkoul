import type { Metadata } from "next";

import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./globals.css";

import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: {
    default: "كشكول — دفتر تعلّم",
    template: "%s — كشكول",
  },
  description:
    "دفتر تعلّم مفتوح: كل حاجة بتعلمها بتتكتب هنا بالشكل اللي أرجعله بعد شهر وأفتكرها بيه.",
  openGraph: {
    title: "كشكول — دفتر تعلّم",
    description: "دفتر تعلّم مفتوح، بيتحدّث كل ما أتعلّم حاجة جديدة.",
    type: "website",
    locale: "ar_EG",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <SiteHeader />
        <main>{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
