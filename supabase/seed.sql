-- ============================================================================
-- Kashkoul — sample entries
--
-- Generated from content/seed-entries.json by scripts/build-seed-sql.mjs.
-- Run it after 0001_init.sql, in the same SQL editor.
-- Safe to run more than once: a row is skipped if its slug already exists.
-- Delete these three entries whenever you like.
-- ============================================================================

insert into public.entries (id, slug, title, source_url, source_type, summary, points, terms, code, tags, takeaway, status, published_at)
values
  ('7f3a1c2e-9b4d-4a1e-8f2c-1d5e6a7b8c90',
   'event-loop',
   'الـ Event Loop: ليه setTimeout(fn, 0) مش أسرع من Promise',
   'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Execution_model',
   'article',
   'JavaScript بتشتغل على thread واحد، فالكود بيتنفذ واحد ورا التاني ومفيش حاجة بتقاطعه. اللي بيخلي الترتيب يبان غريب إن فيه طابورين انتظار مش واحد: طابور للـ microtasks (الـ promises) وطابور للـ macrotasks (setTimeout والأحداث). الـ event loop بيفضّي الأول بالكامل قبل ما ياخد حاجة من التاني.',
   '["الكود المتزامن بيتنفذ على الـ call stack، والـ stack مش بيتقاطع في النص.","setTimeout(fn, 0) معناها «حط fn في الطابور»، مش «نفّذها دلوقتي».","كل promise callback بيتحط في طابور الـ microtasks، والطابور ده بيتفضّى قبل أي setTimeout.","لو الـ microtasks بتولّد microtasks جديدة، الـ macrotasks ممكن تتأخر أكتر من المتوقع."]'::jsonb,
   '[{"term":"Call stack","meaning":"المكان اللي الدوال بتتنفذ فيه. كل دالة بتنادي دالة تانية بتتحط فوقها، وأول ما تخلص بتتشال."},{"term":"Microtask","meaning":"شغل صغير بيتنفذ بعد المهمة الحالية وقبل أي مهمة تانية في الطابور. الـ promise callbacks من هنا."}]'::jsonb,
   'console.log("1");

setTimeout(() => console.log("2"), 0);

Promise.resolve().then(() => console.log("3"));

console.log("4");

// 1, 4, 3, 2 — the promise lands before the timer',
   array['javascript', 'async']::text[],
   'لو الترتيب طلع غريب، ابص على طابور الـ microtasks قبل ما تشك في الكود نفسه.',
   'published',
   '2026-12-07T10:20:00+02:00'),
  ('2b8e4d1f-6c3a-4f9b-9d2e-3a4b5c6d7e8f',
   'server-components',
   'Server Components: الكومبوننت بيتبعت للمتصفح ولا لأ؟',
   'https://nextjs.org/docs/app/getting-started/server-and-client-components',
   'article',
   'في App Router الكومبوننت بيبقى Server Component افتراضياً، وده معناه إنه بيتنفذ على السيرفر والـ JavaScript بتاعه مش بيوصل للمتصفح أصلاً. ''use client'' مش معناها إن الكومبوننت بيتعمل له render في المتصفح بس؛ معناها إنه محتاج يتبعت كـ JS ويتعمل له hydration. القاعدة العملية: السيرفر هو الافتراضي، والـ client استثناء بتكتبه لما تحتاجه.',
   '["أي useState أو onClick أو useEffect محتاج كومبوننت client.","كومبوننت client مش بيقدر يستورد كومبوننت سيرفر، لكن السيرفر بيقدر يبعتله كومبوننت سيرفر كـ children.","جلب الداتا يفضل في السيرفر، والـ client يستقبل props جاهزة بدل ما يعمل fetch بنفسه.","الحدود بتتحدد بـ ''use client'' في أول الملف، ومش بتنزل على الكومبوننتس اللي جاية كـ children من بره."]'::jsonb,
   '[{"term":"Hydration","meaning":"إن المتصفح ياخد الـ HTML الجاهز ويربطه بالـ JavaScript بتاعه عشان الصفحة تبقى تفاعلية."},{"term":"Client boundary","meaning":"المكان اللي بيبدأ منه الكود اللي بيتبعت للمتصفح. كل حاجة جواه بتبقى client إلا اللي بيتعمل له تمرير من السيرفر."}]'::jsonb,
   '// app/notes/page.tsx — runs on the server
import { getNotes } from "@/lib/notes";
import { NotesList } from "./notes-list";

export default async function Page() {
  const notes = await getNotes();   // no JS shipped for this
  return <NotesList notes={notes} />; // NotesList may be a client component
}',
   array['nextjs', 'react']::text[],
   'لو الكومبوننت مش محتاج حالة ولا تفاعل، سيبه سيرفر. ''use client'' استثناء، مش بداية.',
   'published',
   '2026-12-03T21:05:00+02:00'),
  ('5c1d9e2a-4f7b-4c3d-8e1f-2a3b4c5d6e7f',
   'postgres-index',
   'Postgres Index: مش كل index بيتستخدم',
   null,
   'other',
   'الـ index مش بيخلي الاستعلام أسرع لوحده. الـ planner بيقارن تكلفة إنه يقرا الـ index مع تكلفة إنه يقرا الجدول كله، وبيختار الأرخص، وعلى جدول صغير الجدول كله أرخص فبيسيب الـ index. وفيه حالة تانية بتلخبط الناس: index على عمود، واستعلام بيفلتر عليه بعد دالة، فالـ index العادي مش بيتستخدم خالص.',
   '["الـ B-tree index مفيد للـ equality والـ range والترتيب، مش للبحث النصي جوه النص.","index على created_at مش هيساعد استعلام بيفلتر على date_trunc(''day'', created_at).","كل index بيبطّئ الـ insert والـ update، لأنه بيتكتب مع كل صف جديد.","EXPLAIN ANALYZE هو اللي بيقولك الـ index اشتغل ولا لأ، مش الإحساس إن الصفحة بقت أسرع."]'::jsonb,
   '[{"term":"Query planner","meaning":"الجزء اللي بيحوّل الـ SQL لخطة تنفيذ، وبيختار بين index scan وseq scan حسب التكلفة المتوقعة."},{"term":"Seq scan","meaning":"إن الداتا بيز تقرا الجدول صف ورا صف. على جدول صغير دي أسرع من الـ index فعلاً."}]'::jsonb,
   '-- what the planner actually did
explain analyze
select id, title
from entries
where published_at > now() - interval ''30 days''
order by published_at desc;',
   array['postgres', 'performance']::text[],
   'قبل ما تضيف index، شوف الخطة على بيانات حقيقية. على جدول صغير الـ index غالباً مش هيتستخدم.',
   'published',
   '2026-11-26T18:40:00+02:00')
on conflict (slug) do nothing;
