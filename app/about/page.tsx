import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "عن الدفتر",
  // Without this the root layout's canonical ("/") follows every page that does
  // not set one, and /about would tell Google it is the home page.
  alternates: { canonical: "/about" },
};

/**
 * The personal paragraph is written for Sayed, not by him.
 * Change it to your own words before this goes live.
 */
export default function AboutPage() {
  return (
    <section className="page" style={{ paddingBlockStart: "var(--kk-space-12)" }}>
      <div className="kk-sheet">
        <div className="kk-margin-col">
          <span className="kk-meta">About</span>
        </div>

        <h1 className="entry-title">عن الدفتر</h1>

        <div className="kk-ruled prose-note" style={{ marginBlockStart: "var(--kk-space-4)" }}>
          <p>
            كشكول دفتر واحد، مش أرشيف. الفكرة إن كل حاجة بتعلمها تتكتب هنا بنفس
            الشكل، عشان أرجع لها بعد شهر وأفتكرها في دقيقة بدل ما أرجع للفيديو
            ساعة تانية.
          </p>
          <p>
            كل مدخلة فيها: ملخص قصير، نقاط كل واحدة فكرة واحدة، المصطلحات اللي
            كانت غامضة وشرحها، والكود لو فيه. وآخر سطر بيقول لو رجعت له بعد شهر
            أفتكر إيه.
          </p>
          <p>
            الدفتر عام. مش عشان حد يتعلم منه، لكن عشان اللي شغال في نفس المجال
            يعرف أنا واقف فين دلوقتي، واللي بدأ بعدي يلاقي الطريق مرسوم.
          </p>
        </div>

        <h2 className="kk-label">مين بيكتب</h2>
        <div className="kk-ruled prose-note">
          <p>
            اسمي سيد. بتعلم JavaScript وNode وNext، وحاجات الباك اند اللي بتخلي
            الحاجة تشتغل بعد ما تسيب اللابتوب. بكتب هنا بالمصري عشان أرجع أقرا
            وأنا فاهم، مش عشان أبان.
          </p>
        </div>
      </div>
    </section>
  );
}
