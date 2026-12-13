import { logPush, pushConfigured, sendPush } from "@/lib/push";
import { viewerFromRequest } from "@/lib/tracker-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "Did it work?" in one tap.
 *
 * Sends one real notification through the same path the real ones take, so a
 * phone that buzzes here is a phone that will buzz in the morning.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = await viewerFromRequest(request);
  if (!auth) return Response.json({ error: "unauthorized" }, { status: 401 });

  if (!pushConfigured()) {
    return Response.json(
      { error: "setup", message: "مفاتيح الإشعارات (VAPID) مش متظبطة على السيرفر." },
      { status: 503 },
    );
  }

  const payload = {
    title: "كشكول — إشعار تجريبي",
    body: "لو وصلتك الرسالة دي، الإشعارات شغالة على الجهاز ده. هتوصلك رسالة كل صباح بردود التقديمات، ورسالة كل ما تنزل مدخلة جديدة.",
    detail: `إشعار تجريبي اتبعت في ${new Date().toISOString()}`,
    url: "/notifications",
    tag: "kashkoul-test",
  };

  const result = await sendPush(payload);
  await logPush({ kind: "test", payload, result });

  return Response.json({
    ...result,
    message:
      result.sent > 0
        ? `اتبعت لـ ${result.sent} جهاز.`
        : "مفيش جهاز مفعّل على السيرفر، فعّل الإشعارات على الموبايل الأول.",
  });
}
