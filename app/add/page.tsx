import type { Metadata } from "next";

import { SourceIngest } from "@/components/SourceIngest";

export const metadata: Metadata = {
  title: "ضيف مدخلة",
  // A private page on a public site: out of search, out of link previews.
  robots: { index: false, follow: false, nocache: true },
};

export default function AddPage() {
  return (
    <section className="page">
      <div className="section-head">
        <h2>ضيف مدخلة</h2>
      </div>
      <p className="tracker__intro">
        أربع طرق تدخل بيها حاجة للدفتر: لينك يوتيوب، لينك مقال، ملف PDF، أو نوتس
        كتبتها بنفسك. كلهم بيطلعوا بنفس الشكل: عنوان، ملخص، نقاط، مصطلحات، وفصول.
        نفس الحاجة متتسجلش مرتين.
      </p>
      <SourceIngest />
    </section>
  );
}
