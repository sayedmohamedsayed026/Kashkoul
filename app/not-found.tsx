import Link from "next/link";

export default function NotFound() {
  return (
    <section className="page">
      <div className="kk-sheet">
        <div className="kk-margin-col">
          <span className="kk-meta">404</span>
        </div>
        <div className="writing">
          <h1 className="entry-title">الصفحة دي مش موجودة.</h1>
          <p className="text-small text-ink-soft" style={{ marginBlockStart: "var(--kk-space-3)" }}>
            يمكن اللينك قديم، أو المدخلة اتشالت.{" "}
            <Link className="kk-link" href="/">
              ارجع للمدخلات
            </Link>
            .
          </p>
        </div>
      </div>
    </section>
  );
}
