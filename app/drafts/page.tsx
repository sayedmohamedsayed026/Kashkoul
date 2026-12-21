import type { Metadata } from "next";

import { DraftsPanel } from "@/components/owner/DraftsPanel";

export const metadata: Metadata = {
  title: "المسودات",
  // The owner's desk, not a page of the notebook.
  robots: { index: false, follow: false, nocache: true },
};

export default function DraftsPage() {
  return (
    <section className="page drafts-page">
      <div className="section-head">
        <h2>المسودات</h2>
      </div>
      <p className="tracker__intro">
        كل مدخلة في الدفتر، المسودات الأول: تعدّل، تنشر، أو تمسح. الصفحة دي لصاحب
        الدفتر بس، ومش بتظهر لحد تاني.
      </p>
      <DraftsPanel />
    </section>
  );
}
