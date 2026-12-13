import { configValue, logPush, sendPush, sentRecently, setConfigValue, webhookSecretMatches } from "@/lib/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A new solution is live.
 *
 * Solutions are markdown files in the repository, so "a new one" is known only
 * to the build that ships it: `npm run build` compares the files against the
 * list stored here and posts whatever is missing. This route keeps the list and
 * sends the one notification, so the build script never holds a VAPID key.
 */

type Body = { solutions?: { slug?: string; title?: string }[] };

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

  const listed = (body.solutions ?? [])
    .map((item) => ({ slug: (item.slug ?? "").trim(), title: (item.title ?? "").trim() }))
    .filter((item) => item.slug.length > 0);

  const stored = await configValue("solutions_seen");
  const seen = new Set<string>(
    (() => {
      try {
        const parsed: unknown = stored ? JSON.parse(stored) : [];
        return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
      } catch {
        return [];
      }
    })(),
  );

  const fresh = listed.filter((item) => !seen.has(item.slug));

  // First run: the site already has solutions, and announcing all of them at
  // once would be noise. Learn the list, send nothing.
  if (stored === null) {
    await setConfigValue("solutions_seen", JSON.stringify(listed.map((item) => item.slug)));
    return Response.json({ learned: listed.length, sent: 0 });
  }

  if (fresh.length === 0) {
    return Response.json({ fresh: 0, sent: 0 });
  }

  const first = fresh[0];
  const dedupeKey = fresh.map((item) => item.slug).sort().join(",");
  if (await sentRecently("new-solution", dedupeKey, 60)) {
    return Response.json({ skipped: "already-sent", fresh: fresh.length });
  }

  const payload = {
    title: fresh.length === 1 ? "حل جديد في كشكول" : `${fresh.length} حلول جديدة في كشكول`,
    body:
      fresh.length === 1
        ? (first?.title ?? "").slice(0, 200)
        : fresh
            .slice(0, 3)
            .map((item) => item.title)
            .join(" · ")
            .slice(0, 200),
    detail: fresh.map((item) => item.title).join("\n"),
    url: fresh.length === 1 && first ? `/solutions/${encodeURIComponent(first.slug)}` : "/solutions",
    tag: "kashkoul-solutions",
  };

  const result = await sendPush(payload);
  await logPush({ kind: "new-solution", payload, result, dedupeKey });
  await setConfigValue("solutions_seen", JSON.stringify(listed.map((item) => item.slug)));

  return Response.json({ fresh: fresh.length, slugs: fresh.map((item) => item.slug), ...result });
}
