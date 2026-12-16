/**
 * What the page shows while the server is still fetching.
 *
 * The entry page used to wait for three database round trips before painting
 * anything, so a title click felt like nothing happened. A skeleton at the
 * route boundary paints immediately and fills in when the data lands.
 *
 * These blocks are the page's own geometry, not a generic spinner: same page
 * width, same title size, same chapter rows, so the real content drops into
 * place instead of pushing everything down.
 */

function Chip() {
  return <span className="sk sk--chip" />;
}

function Line({ width }: { width: string }) {
  return <span className="sk sk--line" style={{ inlineSize: width }} />;
}

export function SkeletonEntry() {
  return (
    <article className="page sk-page" role="status" aria-label="بيحمّل المدخلة">
      <div className="sk-row">
        <Chip />
        <Chip />
        <Chip />
      </div>
      <span className="sk sk--title" />
      <span className="sk sk--meta" />
      <div className="sk-stack">
        <Line width="100%" />
        <Line width="96%" />
        <Line width="88%" />
      </div>
      <div className="sk-stack">
        <Line width="72%" />
        <Line width="94%" />
        <Line width="90%" />
      </div>
      <div className="sk-chapters">
        {[0, 1, 2, 3, 4].map((index) => (
          <span className="sk sk--chapter" key={index} />
        ))}
      </div>
    </article>
  );
}

export function SkeletonList({ rows = 6 }: { rows?: number }) {
  return (
    <div className="page sk-page" role="status" aria-label="بيحمّل المدخلات">
      <span className="sk sk--heading" />
      {Array.from({ length: rows }, (_, index) => (
        <div className="sk-item" key={index}>
          <span className="sk sk--line" style={{ inlineSize: "38%" }} />
          <span className="sk sk--line" style={{ inlineSize: "86%" }} />
          <span className="sk sk--line" style={{ inlineSize: "62%" }} />
        </div>
      ))}
    </div>
  );
}

export function SkeletonArticle() {
  return (
    <article className="page sk-page" role="status" aria-label="بيحمّل الصفحة">
      <span className="sk sk--title" />
      <span className="sk sk--meta" />
      <div className="sk-stack">
        <Line width="100%" />
        <Line width="92%" />
        <Line width="97%" />
        <Line width="70%" />
      </div>
    </article>
  );
}
