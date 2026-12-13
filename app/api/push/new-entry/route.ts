import { logPush, sendPush, sentRecently, webhookSecretMatches } from "@/lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A new entry is live.
 *
 * Nothing in this app polls for new notes: the database calls this route the
 * moment a row in `entries` becomes published (see 0004_push.sql), so the
 * notification is as immediate as the write itself. The caller proves it is the
 * database by presenting the secret that only push_config and this server know.
 */

type Body = { slug?: string; title?: string; takeaway?: string };

export async function POST(request: Request): Promise<Response> {
  const presented = request.headers.get("x-push-secret") ?? "";
  if (!(await webhookSecretMatches(presented))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return Response.json({ error: "bad-json" }, { status: 400 });
  }

  const slug = (body.slug ?? "").trim();
  const title = (body.title ?? "").trim();
  if (!slug || !title) return Response.json({ error: "missing-fields" }, { status: 400 });

  // The trigger fires once per publish, but a retry or a replayed webhook must
  // not become a second notification for the same note.
  if (await sentRecently("new-entry", slug, 60)) {
    return Response.json({ skipped: "already-sent", slug });
  }

  const takeaway = (body.takeaway ?? "").trim();
  const payload = {
    title: "مدخلة جديدة في كشكول",
    body: takeaway ? `${title} — ${takeaway}`.slice(0, 220) : title.slice(0, 200),
    detail: title,
    url: `/n/${encodeURIComponent(slug)}`,
    tag: `kashkoul-entry-${slug}`,
  };

  const result = await sendPush(payload);
  await logPush({ kind: "new-entry", payload, result, dedupeKey: slug });

  return Response.json({ slug, ...result });
}
