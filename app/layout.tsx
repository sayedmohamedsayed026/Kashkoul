import type { Metadata, Viewport } from "next";

import "@fontsource/cairo/400.css";
import "@fontsource/cairo/600.css";
import "@fontsource/cairo/700.css";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./globals.css";

import { ServiceWorker } from "@/components/ServiceWorker";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { OG_SIZE, SITE_URL } from "@/lib/site";
import { DARK_PAPER, THEME_STORAGE_KEY } from "@/lib/theme-colors";

export const metadata: Metadata = {
  title: {
    default: "كشكول — دفتر تعلّم",
    template: "%s — كشكول",
  },
  description:
    "دفتر تعلّم مفتوح: كل حاجة بتعلمها بتتكتب هنا بالشكل اللي أرجعله بعد شهر وأفتكرها بيه.",
  applicationName: "كشكول",
  metadataBase: new URL(SITE_URL),
  alternates: { canonical: "/" },
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: [{ url: "/favicon.ico" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "كشكول",
    statusBarStyle: "default",
  },
  openGraph: {
    title: "كشكول — دفتر تعلّم",
    description: "دفتر تعلّم مفتوح، بيتحدّث كل ما أتعلّم حاجة جديدة.",
    type: "website",
    locale: "ar_EG",
    url: "/",
    siteName: "كشكول",
    images: [
      {
        url: "/og/home",
        width: OG_SIZE.width,
        height: OG_SIZE.height,
        alt: "كشكول — دفتر تعلّم",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "كشكول — دفتر تعلّم",
    description: "دفتر تعلّم مفتوح، بيتحدّث كل ما أتعلّم حاجة جديدة.",
    images: ["/og/home"],
  },
};

export const viewport: Viewport = {
  themeColor: DARK_PAPER,
  width: "device-width",
  initialScale: 1,
};

/* Runs before the first paint so a light-mode reader never sees a dark flash. */
const themeScript = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-kk-theme",t);}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-kk-theme is the switch the tokens file reads; dark is what ships.
    <html lang="ar" dir="rtl" data-kk-theme="dark">
      <head>
        {/* Next emits the modern mobile-web-app-capable; iOS before 16.4 still
            reads the apple-prefixed one when the app is opened from the home screen. */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <SiteHeader />
        <main>{children}</main>
        <SiteFooter />
        <ServiceWorker />
      </body>
    </html>
  );
}
