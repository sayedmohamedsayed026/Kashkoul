import { NoteRow } from "@/components/NoteRow";
import { listPublished } from "@/lib/entries";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const entries = await listPublished();

  return (
    <>
      <section className="page hero">
        <h1>اللي بتعلمه، مكتوب.</h1>
        <p>
          كل حاجة بتعلمها بتتحوّل لمدخلة واحدة بنفس الشكل: نقاط، مصطلحات، والكود
          لو فيه. مش أرشيف، ده اللي لسه فاكره.
        </p>
      </section>

      <section className="page" aria-labelledby="latest">
        <div className="section-head">
          <h2 id="latest">أحدث المدخلات</h2>
          <span className="section-count">{String(entries.length).padStart(2, "0")}</span>
        </div>

        {entries.length === 0 ? (
          <p className="empty-note">لسه مفيش مدخلات منشورة.</p>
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
