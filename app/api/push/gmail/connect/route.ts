import { consentUrl, googleConfigured } from "@/lib/gmail";
import { setConfigValue } from "@/lib/push";
import { viewerFromRequest } from "@/lib/tracker-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Hands back the Google page that asks for read-only Gmail access, once.
 *
 * The page opens this with the owner's session, gets a URL back, and goes
 * there. The state value proves the answer that comes back belongs to a
 * request this server actually started.
 */
export async function GET(request: Request): Promise<Response> {
  const auth = await viewerFromRequest(request);
  if (!auth) return Response.json({ error: "unauthorized" }, { status: 401 });

  if (!googleConfigured()) {
    return Response.json(
      {
        error: "google-not-configured",
        message: "GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET مش متظبطين على السيرفر.",
      },
      { status: 503 },
    );
  }

  const state = crypto.randomUUID();
  await setConfigValue("gmail_state", `${state}|${Date.now()}`);
  const url = consentUrl(state);
  if (!url) return Response.json({ error: "google-not-configured" }, { status: 503 });

  return Response.json({ url });
}
