import { exchangeCode } from "@/lib/gmail";
import { configValue, setConfigValue } from "@/lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Where Google comes back. The one-time code becomes a refresh token, which is
 * written straight into push_config and never shown to anyone: not to the
 * browser, not to a log line.
 */

function page(title: string, body: string, status: number): Response {
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #2C2B2B; color: #F5F2F0;
         font-family: "Cairo", system-ui, sans-serif; padding: 24px; }
  main { max-width: 34rem; background: #18181B; border: 1px solid rgba(255,255,255,.1); border-radius: 24px; padding: 24px; }
  h1 { font-size: 1.1rem; margin: 0 0 12px; }
  p { color: #A8A3A0; line-height: 1.7; margin: 0 0 16px; }
  a { color: #E88BA0; }
</style>
</head>
<body><main><h1>${title}</h1><p>${body}</p><p><a href="/notifications">ارجع لصفحة الإشعارات</a></p></main></body>
</html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const denied = url.searchParams.get("error");
  if (denied) {
    return page("مش اتربط", "جوجل رجّع إنك رفضت الوصول، أو حصل خطأ قبل الموافقة. جرّب تاني من صفحة الإشعارات.", 400);
  }

  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";

  const stored = await configValue("gmail_state");
  const [expected, stamp] = (stored ?? "").split("|");
  if (!expected || expected !== state) {
    return page("الطلب مش معروف", "الرابط ده مش من طلب بدأ من الموقع، أو إنه استُخدم قبل كده. ابدأ من صفحة الإشعارات تاني.", 400);
  }
  if (!stamp || Date.now() - Number(stamp) > 15 * 60_000) {
    return page("الرابط انتهت صلاحيته", "الربط لازم يتم في ربع ساعة. ابدأ من صفحة الإشعارات تاني.", 400);
  }
  if (!code) {
    return page("مفيش كود", "جوجل مارجّعش كود الربط. جرّب تاني من صفحة الإشعارات.", 400);
  }

  const result = await exchangeCode(code);
  await setConfigValue("gmail_state", "");

  if (!result.ok) {
    return page(
      "الربط مكملش",
      "جوجل مقبلش الطلب. غالبًا لازم توافق على الوصول للقراءة بس، أو إن التطبيق محتاج تفعيل في Google Cloud. جرّب تاني، ولو كررت نفس المشكلة قوللي.",
      502,
    );
  }

  return page(
    "جيميل اتربط",
    `بقيت أقدر أقرا الإيميلات الواردة على ${result.email ?? "حسابك"} (قراءة بس، مش إرسال) عشان أعرف مين ردّ على تقديماتك. الصفحة دي اتقفلت خلاص، ارجع لصفحة الإشعارات.`,
    200,
  );
}
