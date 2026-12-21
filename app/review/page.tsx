import type { Metadata } from "next";

import { ReviewCards } from "@/components/owner/ReviewCards";

export const metadata: Metadata = {
  title: "مراجعة",
  // A private page: out of search, out of link previews.
  robots: { index: false, follow: false, nocache: true },
};

export default function ReviewPage() {
  return (
    <section className="page review-page">
      <div className="section-head">
        <h2>مراجعة</h2>
      </div>
      <p className="tracker__intro">
        ٤ كروت من المدخلات اللي بقالها فترة ما شفتهاش: مصطلح ومعناه، أو فصل ونقاطه.
        شوف الإجابة، وبعدها قول فاكره ولا نسيته — واللي تنساه بيرجعلك بكرة.
      </p>
      <ReviewCards />
    </section>
  );
}
