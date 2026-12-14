export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function innertube(vid: string, client: Record<string, unknown>, cid: number) {
  try {
    const res = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": (client.userAgent as string) ?? UA,
        "X-Youtube-Client-Name": String(cid),
        "X-Youtube-Client-Version": String(client.clientVersion),
      },
      body: JSON.stringify({ context: { client }, videoId: vid }),
      cache: "no-store",
    });
    if (!res.ok) return { http: res.status };
    const data = (await res.json()) as any;
    const tracks = data?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
    return {
      http: res.status,
      status: data?.playabilityStatus?.status,
      reason: data?.playabilityStatus?.reason?.slice?.(0, 80),
      tracks: tracks.length,
      langs: tracks.slice(0, 5).map((t: any) => `${t.languageCode}${t.kind ? ":" + t.kind : ""}`),
      first: tracks[0]?.baseUrl ?? null,
    };
  } catch (e) {
    return { err: String(e).slice(0, 120) };
  }
}

export async function GET(request: Request) {
  const vid = new URL(request.url).searchParams.get("vid") ?? "7gJFHjXscr8";
  const out: Record<string, unknown> = { vid };

  try {
    const o = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${vid}&format=json`,
      { cache: "no-store" },
    );
    const d = (await o.json().catch(() => ({}))) as any;
    out.oembed = { http: o.status, title: d.title?.slice(0, 40), author: d.author_name };
  } catch (e) {
    out.oembed = { err: String(e).slice(0, 80) };
  }

  try {
    const page = await fetch(`https://www.youtube.com/watch?v=${vid}&hl=en`, {
      headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
      cache: "no-store",
    });
    const html = await page.text();
    const m = html.match(/"captionTracks":(\[.*?\])\s*,\s*"/);
    out.watch = {
      http: page.status,
      bytes: html.length,
      tracks: m ? (JSON.parse(m[1] ?? "[]") as unknown[]).length : 0,
      login: html.includes("LOGIN_REQUIRED"),
    };
    if (m) {
      const tracks = JSON.parse(m[1] ?? "[]") as any[];
      out.watchLangs = tracks.slice(0, 5).map((t) => `${t.languageCode}${t.kind ? ":" + t.kind : ""}`);
      const cap = await fetch(String(tracks[0]?.baseUrl ?? "") + "&fmt=json3", {
        headers: { "User-Agent": UA, "Accept-Language": "en" },
        cache: "no-store",
      });
      const body = await cap.text();
      out.timedtext = { http: cap.status, bytes: body.length, head: body.slice(0, 60) };
    }
  } catch (e) {
    out.watch = { err: String(e).slice(0, 120) };
  }

  out.web = await innertube(vid, { clientName: "WEB", clientVersion: "2.20240726.00.00", hl: "en", gl: "US" }, 1);
  out.android = await innertube(
    vid,
    {
      clientName: "ANDROID",
      clientVersion: "19.09.37",
      androidSdkVersion: 30,
      hl: "en",
      gl: "US",
      userAgent: "com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip",
    },
    3,
  );

  return Response.json(out);
}
