import type { Metadata } from "next";
import Link from "next/link";

import { VideoIngest } from "@/components/VideoIngest";

export const metadata: Metadata = {
  title: "ضيف فيديو",
  // A private page on a public site: out of search, out of link previews.
  robots: { index: false, follow: false, nocache: true },
};

export default function AddVideoPage() {
  return (
    <section className="page">
      <div className="section-head">
        <h2>ضيف فيديو</h2>
      </div>
      <p className="tracker__intro">
        الصق لينك فيديو من يوتيوب، وأنا أقرا ترجمته وأكتبه مدخلة في الدفتر بنفس
        الشكل: عنوان، ملخص، نقاط، مصطلحات، والفصول بتوقيتاتها. الفيديو اللي
        متسجل قبل كده مش هيتكرر.
      </p>
      <VideoIngest />
      <p className="ask__note">
        لو حاجة مش راضية تشتغل،{" "}
        <Link className="kk-link" href="/notifications">
          صفحة الإشعارات
        </Link>{" "}
        فيها إعدادات الموقع.
      </p>
    </section>
  );
}
