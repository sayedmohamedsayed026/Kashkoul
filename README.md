# كشكول — Kashkoul

دفتر تعلّم مفتوح: كل مدخلة بنفس الشكل، والموقع بيقرا بس.

Next.js (App Router) + TypeScript + Tailwind CSS + Supabase (Postgres).

---

## اللي بيتحصل بالترتيب

### 1. مشروع Supabase

اعمل مشروع جديد على [supabase.com](https://supabase.com). استنى لحد ما الداتا بيز تخلص تجهيز.

### 2. الجداول

افتح **SQL Editor** في Supabase، والصق الملف ده كله وشغّله:

```
supabase/migrations/0001_init.sql
```

ده بيعمل: جدول `entries`، الفهارس، الـ triggers، وتشغيل RLS بحيث العام يقدر يقرا
المدخلات المنشورة بس، ومفيش أي كتابة من غير `service_role`.

ولو عايز المدخلة تتقسّم لدروس ومواضيع، شغّل كمان:

```
supabase/migrations/0003_entry_lessons.sql
```

بعد كده، لو عايز الثلاث مدخلات التجريبية، شغّل الملف التاني في نفس الـ SQL Editor:

```
supabase/seed.sql
```

الملف ده بيتولّد من `public/sw.js              service worker: نت-أول للصفحات، كاش-أول للأصول
public/icons/             أيقونات التطبيق (192, 512, maskable, apple-touch)
content/seed-entries.json` بأمر `npm run seed:sql`، وتقدر تحذف
المدخلات التلاتة في أي وقت.

### 3. متغيرات البيئة

انسخ `.env.example` لـ `.env.local` وحط القيمتين:

| المتغير | من فين في Supabase |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → Data API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API Keys → anon / public |

الـ anon key مفتاح عام، طبيعي يتبعت للمتصفح: الـ RLS هي اللي بتمنعه من أي حاجة غير
قراءة المدخلات المنشورة.

**مفيش `service_role` في الموقع خالص.** المفتاح ده بيتخطى الـ RLS، فمكانه برّه
التطبيق (في اللحظة اللي بتضيف فيها مدخلة)، وعمره ما يتحط في متغير `NEXT_PUBLIC_*`
ولا في كود بيوصل للمتصفح.

### 4. تشغيل محلي

```bash
npm install
npm run dev
```

من غير متغيرات بيئة، الموقع بيرندر المدخلات اللي في `public/sw.js              service worker: نت-أول للصفحات، كاش-أول للأصول
public/icons/             أيقونات التطبيق (192, 512, maskable, apple-touch)
content/seed-entries.json`،
فبتشوف الشكل الحقيقي قبل ما توصل Supabase.

### 5. النشر

ارفع الريبو على Vercel، وضيف نفس المتغيرين في Project → Settings → Environment
Variables. مفيش خطوة تانية.

---

## المدخلات بتتضاف من برّه الموقع

مفيش صفحة admin، ومفيش باسورد في الموقع. الموقع بيقرا بس.

المدخلة بتتكتب في Supabase مباشرة بالـ `service_role` key من برّه التطبيق، وبعدها
بتظهر على الموقع في أول تحميل للصفحة، من غير deploy: القراءة في `lib/supabase.ts`
بتشتغل بـ `cache: "no-store"` وكل الصفحات اللي فيها داتا `force-dynamic`.

مثال إضافة مدخلة بالـ REST API:

```bash
export SUPABASE_SERVICE_ROLE_KEY=...   # Project Settings → API Keys → service_role

curl -X POST "https://<project-ref>.supabase.co/rest/v1/entries" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "slug": "node-streams",
    "title": "الـ Streams في Node",
    "source_url": "https://nodejs.org/api/stream.html",
    "source_type": "article",
    "summary": "الملخص هنا.",
    "points": ["نقطة واحدة لكل فكرة."],
    "terms": [{"term": "Buffer", "meaning": "الشرح في سطرين."}],
    "code": null,
    "tags": ["node", "backend"],
    "takeaway": "السطر اللي عايز أفتكره بعد شهر.",
    "status": "published"
  }'
```

`published_at` مش محتاج تبعته: الـ trigger بيحطه وقت النشر لو سيبته فاضي.
`slug` لازم يكون فريد — لو مكرر، الـ request هيرجع خطأ 409.

### المدخلة المتقسّمة: دروس ← مواضيع ← مواضيع فرعية

المدخلة العادية ملاحظة واحدة طويلة. المدخلة المتقسّمة صفحة مذاكرة: **دروس**
مرتّبة، كل درس جواه **مواضيع**، وكل موضوع جواه **مواضيع فرعية**. الطالب بيمشي
عليها بالترتيب، وكل جزء ليه عنوان ولينك خاص بيه.

التقسيم بيتحفظ في جدول `entry_nodes` (شوف `0003_entry_lessons.sql`): صف واحد لكل
جزء، و`kind` + `parent_id` هما اللي بيعملوا الشكل. الـ trigger بيمنع إن موضوع
يتعلّق بموضوع، أو إن درس يبقى جوه درس.

**المدخلة اللي مالهاش أجزاء شغّالة زي ما هي**: الصفحة بترسمها ملاحظة واحدة
بالظبط زي الأول، فمفيش حاجة قديمة اتكسرت.

الكتابة بتتم من الـ endpoint، بالـ `service_role` key بس (المفتاح العام بياخد 401):

```bash
curl -X POST https://kashkouly.vercel.app/api/entries/ingest \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "slug": "github-actions",
    "title": "كورس GitHub Actions كامل",
    "summary": "الملخص في سطرين.",
    "takeaway": "السطر اللي عايز أفتكره بعد شهر.",
    "status": "published",
    "source_url": "https://youtu.be/7gJFHjXscr8",
    "source_type": "video",
    "tags": ["GitHub Actions", "CI/CD"],
    "lessons": [
      {
        "title": "الأساسيات",
        "body": "باراجراف أول.\n\n- نقطة أولى\n- نقطة تانية\n\nوبعده باراجراف فيه `uses` و **تشديد**.",
        "code": "on: push\njobs:\n  test:\n    runs-on: ubuntu-latest",
        "topics": [
          {
            "title": "الـ workflow",
            "body": "الملف بيتحط في `.github/workflows`.",
            "subtopics": [
              { "title": "الـ triggers", "body": "`on:` بتحدد امتى يشتغل." }
            ]
          }
        ]
      }
    ]
  }'
```

- `slug` + `title` + `summary` + `takeaway` مطلوبين. الباقي اختياري.
- نفس الـ `slug` بيحدّث نفس المدخلة بدل ما يضيف واحدة تانية.
- **الأجزاء بتتبدل كمجموعة**: كل مرة تبعت `lessons` كاملة، القديم بيتشال والجديد
  بيتحط. عشان كده مفيش ترتيب بيتحفظ غلط.
- الترتيب هو ترتيبك في المصفوفة: أول درس في `lessons` هو الدرس 1.
- كل جزء بياخد `slug` من عنوانه تلقائيًا (العربي بيفضل عربي)، ولينكه المباشر
  `/n/<slug>#<slug-الجزء>`. مثال: `/n/github-actions#الأساسيات`.
- في `body`: سطر فاضي = باراجراف جديد، وسطور بتبدأ بـ `- ` = ليستة، و`` `code` ``
  بين شرطتين بيتعرض كود، و`**نص**` بيتعرض عريض.
- لو `0003` لسه ما اتشغّلش، الـ endpoint بيرجع 503 برسالة بتقولك تشغّل الملف.

الصفحة بتعرض فوق "خطة الدرس" (كل الدروس ومواضيعها كلينكات)، وشريط ثابت بيقول
إنت في أنهي درس ورقمه من الإجمالي، وفي آخر كل درس لينك للدرس اللي بعده.

---

## الشكل

الملف `styles/kashkoul-tokens.css` هو المصدر الوحيد للألوان والخطوط والمسافات
والـ radii: متغيرات CSS + الـ `@theme` mapping بتاع Tailwind v4. مفيش hex واحد
برّه الملف ده، فتغيير الشكل كله بيحصل من مكان واحد.

- الغامق هو الأساسي: الصفحة `#2C2B2B`، الكارت `#18181B`، سطح الكود `#141416`،
  الحبر `#F5F2F0`، الثانوي `#A8A3A0`، والحدود `rgba(255,255,255,.10)`.
- أكسنت واحد بس: `#BB405C` للـ fills والشرطة والزرار الأساسي. ولما القرمزي يبقى
  نص أو لينك بيستخدم `#E88BA0` (تباين 7.3:1 على الكارت). القرمزي الغامق على نص
  صغير غلط، وده اللي بيتفادى في كل مكان.
- الخطوط: Cairo للعربي، Poppins للاتيني، وJetBrains Mono للتواريخ والوسوم والكود
  والليبلات بس. ممنوع عربي جوه `.kk-meta`، لأن الـ uppercase والـ tracking بيكسروا
  الوصل.
- زوايا كبيرة: 24px للكارت، 16px للبلوكات، 12px للأزرار، وpill للوسوم. مفيش شادو،
  مفيش gradient، مفيش glass.
- الشرطة القصيرة القرمزية (`--kk-margin-rule-width`) هي علامة القسم، والـ metadata
  كله mono.
- فيه نسخة فاتحة جاهزة في نفس الملف: غيّر `data-kk-theme` على `<html>` من `dark`
  لـ `light`، ومفيش كلاس واحد بيتغير.

اللوجو في `components/Wordmark.tsx` لوحده، عشان يتغيّر من غير ما تلمس أي حاجة تانية.

## الملفات

```
app/
  layout.tsx              الخطوط، الـ RTL، الهيدر والفوتر
  page.tsx                /            أحدث المدخلات
  n/[slug]/page.tsx       /n/slug      مدخلة كاملة
  t/[tag]/page.tsx        /t/tag       مدخلات وسم واحد
  about/page.tsx          /about       عن الدفتر
  not-found.tsx
components/               Wordmark, SiteHeader, SiteFooter, NoteRow, TagRow,
                          EntrySearch (بحث + فلتر الوسوم), ThemeToggle, ServiceWorker
lib/
  entries.ts              كل قراءات الداتا (ومسار الـ seed المحلي)
  search.ts               الفلترة والبحث (بيعامل الهمزات والتشكيل)
  theme-colors.ts         الألوان اللي مش بتقرا من CSS: المانيفست وtheme-color
  supabase.ts             عميل قراءة بس، no-store
  format.ts               التواريخ والـ host
  types.ts                شكل الصف وشكل اللي بيتعرض
public/sw.js              service worker: نت-أول للصفحات، كاش-أول للأصول
public/icons/             أيقونات التطبيق (192, 512, maskable, apple-touch)
content/seed-entries.json المدخلات التجريبية — مصدر واحد للـ seed والموقع
scripts/build-seed-sql.mjs  بيولّد supabase/seed.sql من الـ JSON
styles/kashkoul-tokens.css  كل الـ tokens
supabase/migrations/0001_init.sql
supabase/seed.sql
```

## البحث والوضع الفاتح والتطبيق

- **البحث** فوق المدخلات بيشتغل من غير JavaScript: فورم عادي بيروح على
  `/?q=...`. البحث بيلف على العنوان والملخص والوسوم والنقاط والمصطلحات، وبيتعامل
  مع الهمزات والتشكيل، فـ"احاديث" بتلاقي "أحاديث".
- **فلتر الوسوم** فوق المدخلات كمان: أكتر ٦ وسوم ظاهرة، والباقي تحت "كل الوسوم".
  الفلتر والبحث بيشتغلوا مع بعض (`/?q=...&tag=...`).
- **الوضع الفاتح** بيتبدّل من زرار في الهيدر، وبيتحفظ في `localStorage`. سكربت
  صغير في `<head>` بيحط الوضع قبل أول رسم، فمفيش فلاش غامق للي مختار الفاتح.
  الألوان كلها tokens في `styles/kashkoul-tokens.css`، والفاتح مجرد قيم تانية
  لنفس الأسماء.
- **التطبيق (PWA)**: `app/manifest.ts` + `public/sw.js`. الصفحات نت-أول (يعني
  مدخلة جديدة بتظهر على طول)، والأصول كاش-أول، و`/offline` بديل لما النت يقطع.
  الأيقونات متولّدة من نفس الهوية: مربع فحمي، شرطة قرمزية، وحرف الكاف.

## كارد المشاركة (Open Graph)

كل لينك بيتبعت على واتساب أو لينكدإن أو تليجرام بيبان كارد 1200×630: عنوان
المدخلة، أول سطر من الملخص، التاريخ، والوسوم.

- `app/og/[slug]/route.ts` بيرسم الكارد وقت الطلب. `/og/home` للرئيسية،
  و`/og/<slug>` لأي مدخلة. مدخلة جديدة بتاخد كاردها على طول من غير deploy.
- الرسم بـ `@napi-rs/canvas` (Skia) مش `next/og`. satori بيعرض حروف العربي
  موصولة صح لكن بيسيب مسافة كبيرة بين الكلمات، فالكارد بيطلع مكسور.
- الخطوط في `public/fonts` (Cairo variable + JetBrains Mono) وبتتحمّل مرة
  واحدة في كل instance.
- `metadataBase` في `app/layout.tsx` بياخد الأصل من `lib/site.ts`، وينفع
  تغيّره بـ `NEXT_PUBLIC_SITE_URL` لو الدومين اتغيّر.

## اسأل كشكول (الـ agent)

خانة تحت البحث بتسأل بالعربي، والإجابة بتتكتب من المدخلات المنشورة بس.

- **الاسترجاع من غير vectors**: `lib/ask/retrieve.ts` بياخد السؤال، بيوحّد
  الهمزات والتشكيل، بيشيل كلمات الوقف، وبعدها بيحسب لكل مدخلة درجة على حسب
  مكان الكلمة (العنوان، الوسوم، المصطلحات، الملخص، النقاط). مفيش embeddings
  ومفيش فلوس. لما الكوربس يكبر، نفس الحساب ينتقل لـ Postgres full-text مع
  GIN index، والشكل `Hit` ما بيتغيرش.
- **قرار "مش عندي"**: لو أفضل مدخلة مغطّية أقل من ٤٠٪ من كلمات السؤال (أو
  درجتها أقل من ٣)، السيرفر بيرد `not-in-notes` من غير ما يسأل النموذج أصلًا.
  يعني الرفض مش مزاج موديل.
- **الإجابة**: النموذج بياخد المدخلات المرشّحة مرقّمة، وبيرجّع جمل بالمصري
  وكل معلومة معاها رقم المدخلة. الأرقام اللي مش موجودة في القايمة بتتشال،
  فمفيش استشهاد مخترع.
- **المسودة**: لو مفيش حاجة تغطي السؤال، بيقترح يكتب مسودة. المسودة بتتحفظ
  بـ `status: 'draft'` وبس، ومفيش أي مسار في الكود بيحوّلها لـ published.

## متابعة التقديمات (`/tracker`)

صفحة خاصة، مش جزء من الموقع العام: مفيش لينك ليها في الهيدر، ومعلّمة `noindex`،
ومحتاجة دخول. بتعرض كل شركة قدمت فيها، تاريخ التقديم، عدّى كام يوم، وردّوا ولا لأ،
وجنبها مجال الشركة والأدوات اللي شغالة بيها.

- **الدخول**: إيميل وباسورد من غير أي خدمة تانية. أول حساب بيتعمل من الصفحة نفسها،
  وبعد كده التسجيل بيتقفل على مستوى الداتابيز (تريجر على `auth.users` بيرفض أي
  إيميل غير إيميل صاحب الحساب)، فمحدش يقدر يعمل حساب تاني حتى لو نادى Supabase
  مباشرة.
- **الخصوصية**: الجدول عليه RLS بيمنع أي حد يشوف غير صفوفه، وكمان الـ anon key
  مالوش أي صلاحية على الجدول أصلًا — يعني لو الـ policy اتكتبت غلط يوم، المفتاح
  العام لسه مش هيقدر يقرأ صف واحد.
- **مين بيكتب**: الصفحة بتقرا وتعدّل بس. الصفوف بتتضاف من برّه عن طريق
  `POST /api/tracker/ingest` بمفتاح الخدمة — مش من المتصفح ومش من الـ anon key.
  نفس الشركة ونفس الوظيفة بتحدّث الصف الموجود بدل ما تضيف صف تاني، فمسودة
  اتبعتت بتبقى صف واحد بيتحوّل من "مسودة" لـ "مستني".
- **الاستنتاج**: المجال والأدوات بيتحسبوا من الإيميل ومن موقع الشركة، وبيتعرضوا
  وعليهم علامة "مستنتج" لحد ما يعدّلهم. التعديل بيشيل العلامة.

الملف اللي بيتنفّذ مرة واحدة: `supabase/migrations/0002_applications.sql`.

### إضافة صف من برّه (الـ ingest)

```bash
curl -X POST https://kashkouly.vercel.app/api/tracker/ingest \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "company": "3C Online Coding School",
    "role": "Web Development instructor",
    "date": "2026-12-10",
    "status": "draft",
    "link": "https://3cschool.net/careers",
    "field": "تدريب برمجة",
    "stack": ["Node.js", "React"],
    "notes": "مسودة، لسه مابعتهاش.",
    "company_domain": "3cschool.net"
  }'
```

- `company` مطلوب. الباقي اختياري.
- `status`: `draft` (لسه مسودة) أو `sent` (اتبعتت ومستني) أو `replied` (ردّوا). افتراضيًا `sent`.
- `date`: يوم ما اتكتبت أو اتبعتت، بالشكل `YYYY-MM-DD`. افتراضيًا النهاردة.
- `link`: لينك الوظيفة أو صفحة الشركة، وبيظهر في الصفحة كـ "المصدر".
- `field` و`stack`: بيتعرضوا وعليهم علامة "مستنتج" لحد ما يعدّلهم بإيده.
- الرد: `{"action":"created"|"updated", ...}`. نفس `company` + `role` بتحدّث نفس الصف.
- من غير مفتاح الخدمة الرد 401، ومن غير ما المفتاح يكون متظبط على السيرفر 503.

### متغيرات البيئة

`.env.example` في جذر الريبو هو المرجع: كل متغير الكود بيقراه مكتوب فيه مع سطر
بيقول هو إيه ومنين تجيبه، من غير أي قيم حقيقية. `npm run check:env` (وبيشتغل لوحده
قبل `dev` و`build`) بيفشّل البناء في حالتين: متغير في الكود مش مكتوب في
`.env.example`، أو متغير مطلوب مفيش له قيمة. يعني نسيان متغير مابيطلعش موقع فاضي،
بيطلع خطأ بيقولك تحط إيه وفين.

| المتغير | لازم؟ | بيعمل إيه |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | أيوه | رابط مشروع Supabase (Project Settings → Data API) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | أيوه | المفتاح العام؛ RLS بيخليه يقرا المنشور بس |
| `NEXT_PUBLIC_SITE_URL` | لا | أصل الموقع في اللينكات المطلقة. افتراضيًا `https://kashkouly.vercel.app` |
| `GROQ_API_KEY` | لا | مفتاح Groq المجاني (console.groq.com). من غيره الخانة بترجع المدخلات القريبة بس |
| `GROQ_MODEL` | لا | لو عايز موديل معيّن. السلسلة الافتراضية `openai/gpt-oss-120b` وبعده `openai/gpt-oss-20b`، ولو الاتنين اتشالوا بياخد بديل من لستة الموديلات بتاعة الحساب نفسه |
| `GROQ_BASE_URL` | لا | لتوجيه الطلبات لنموذج محلي وقت الاختبار |
| `OPENAI_API_KEY` | لا | مسار نموذج تاني لو Groq مش متظبط. مش مجاني |
| `OPENAI_MODEL` | لا | افتراضيًا `gpt-4o-mini` |
| `SUPABASE_SERVICE_ROLE_KEY` | لا | سيرفر بس. بيخلّي المسودة تتحفظ في الداتا بدل ما تتعرض للنسخ |

## ملاحظة

الفقرة الشخصية في `/about` مكتوبة بصيغة أولى ومحتاجة تتقرا وتتعدّل بكلامك قبل ما
الموقع يبقى عام: `app/about/page.tsx`.
