import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "مفيش اتصال",
};

export default function OfflinePage() {
  return (
    <section className="page" style={{ paddingBlockStart: "var(--kk-space-12)" }}>
      <div className="kk-sheet">
        <div className="kk-margin-col">
          <span className="kk-meta">Offline</span>
        </div>
        <h1 className="entry-title">مفيش اتصال بالنت.</h1>
        <p className="empty-note" style={{ marginBlockStart: "var(--kk-space-3)" }}>
          الصفحة اللي كنت فيها محفوظة عندك، لكن الصفحة دي محتاجة نت. جرّب تاني أول
          ما الاتصال يرجع، أو{" "}
          <Link className="kk-link" href="/">
            ارجع للمدخلات
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
