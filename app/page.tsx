import { NoteRow } from "@/components/NoteRow";
import { listPublished } from "@/lib/entries";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const entries = await listPublished();

  return (
    <>
      <section className="page">
        <div className="kk-sheet">
          <div className="kk-margin-col" aria-hidden="true" />
          <div className="writing">
            <h1 className="text-display font-semibold" style={{ margin: 0 }}>
              اللي بتعلمه، مكتوب.
            </h1>
            <p
              className="text-small text-ink-soft"
              style={{ marginBlockStart: "var(--kk-space-3)", maxWidth: "52ch" }}
            >
              كل حاجة بتعلمها بتتحوّل لمدخلة واحدة بنفس الشكل: نقاط، مصطلحات،
              والكود لو فيه. مش أرشيف، ده اللي لسه فاكره.
            </p>
          </div>
        </div>
      </section>

      <section className="page" aria-labelledby="latest">
        <div className="kk-sheet" style={{ borderBlockStart: "1px solid var(--kk-ink)" }}>
          <div className="kk-margin-col">
            <span className="kk-meta">{String(entries.length).padStart(2, "0")}</span>
          </div>
          <div className="writing">
            <h2 id="latest" className="kk-label">
              أحدث المدخلات
            </h2>
          </div>
        </div>

        {entries.length === 0 ? (
          <p className="text-small text-ink-soft" style={{ paddingBlock: "var(--kk-space-8)" }}>
            لسه مفيش مدخلات منشورة.
          </p>
        ) : (
          <ul className="index">
            {entries.map((entry) => (
              <NoteRow key={entry.id} entry={entry} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
