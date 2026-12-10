import type { Metadata } from "next";

import { Tracker } from "@/components/Tracker";

export const metadata: Metadata = {
  title: "متابعة التقديمات",
  // A private page that happens to live on a public site: keep it out of search
  // and out of link previews.
  robots: { index: false, follow: false, nocache: true },
};

export default function TrackerPage() {
  return (
    <section className="page tracker-page">
      <div className="section-head">
        <h2>متابعة التقديمات</h2>
      </div>
      <p className="tracker__intro">
        كل شركة قدمت فيها، إمتى، وإيه اللي حصل بعدها. الصفحة دي خاصة: مش بتظهر في أي
        حتة تانية في الموقع، ومحتاجة دخول بإيميلك.
      </p>
      <Tracker />
    </section>
  );
}
