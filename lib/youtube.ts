/**
 * YouTube, from a pasted link to a transcript.
 *
 * Two separate problems, and they fail differently:
 *   - the video itself (title, channel, length): oEmbed answers this and keeps
 *     answering it, no key, no quota;
 *   - the transcript: YouTube now refuses anonymous programmatic reads from
 *     server addresses ("Sign in to confirm you're not a bot"), so the free
 *     path only works from some networks. When it is refused and no transcript
 *     provider is configured, this says so plainly instead of inventing a
 *     summary out of the description.
 */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** A video id is exactly eleven of these characters, and nothing else. */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** Every shape a YouTube link arrives in, plus a bare id. */
export function parseVideoId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  if (VIDEO_ID.test(raw)) return raw;

  let url: URL | null = null;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    url = null;
  }

  if (url) {
    const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      if (id && VIDEO_ID.test(id)) return id;
    }
    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      const v = url.searchParams.get("v");
      if (v && VIDEO_ID.test(v)) return v;
      const parts = url.pathname.split("/").filter(Boolean);
      // /embed/ID, /shorts/ID, /live/ID, /v/ID, /e/ID
      if (parts.length >= 2 && ["embed", "shorts", "live", "v", "e"].includes(parts[0] ?? "")) {
        const id = parts[1];
        if (id && VIDEO_ID.test(id)) return id;
      }
    }
  }

  // Anything else with a recognisable id in it: a link wrapped in text, a
  // playlist URL, an app share string.
  const loose = raw.match(/(?:v=|\/)([A-Za-z0-9_-]{11})(?:[&#/?]|$)/);
  return loose?.[1] ?? null;
}

export function watchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

export type VideoMeta = {
  id: string;
  title: string;
  channel: string;
  /** Seconds, when something could tell us; null otherwise. */
  durationSeconds: number | null;
  thumbnail: string | null;
};

/** Title, channel and thumbnail, from YouTube's own oEmbed endpoint. */
export async function fetchMeta(id: string): Promise<VideoMeta> {
  const fallback: VideoMeta = {
    id,
    title: "",
    channel: "",
    durationSeconds: null,
    thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  };
  try {
    const response = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl(id))}&format=json`,
      { headers: { "User-Agent": UA }, cache: "no-store" },
    );
    if (!response.ok) return fallback;
    const data = (await response.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    return {
      id,
      title: (data.title ?? "").trim(),
      channel: (data.author_name ?? "").trim(),
      durationSeconds: null,
      thumbnail: data.thumbnail_url ?? fallback.thumbnail,
    };
  } catch {
    return fallback;
  }
}

export type Transcript = {
  text: string;
  /**
   * The same words with a timecode every ~25 seconds.
   *
   * A stamp per caption is far too much overhead for a three-hour video, and
   * no stamp at all means the summary cannot carry timecodes. One per block is
   * what both the model and the reader need.
   */
  blocks: string;
  lang: string;
  auto: boolean;
  segments: number;
  /** The last caption's start, which is the video's length to within a minute. */
  durationSeconds: number | null;
};

/** Cues grouped into blocks, each stamped once. */
function toBlocks(cues: Cue[]): string {
  const out: string[] = [];
  let bucketStart = -1;
  let bucket: string[] = [];
  const flush = () => {
    if (bucket.length > 0 && bucketStart >= 0) {
      out.push(`[${clock(bucketStart)}] ${bucket.join(" ")}`);
    }
    bucket = [];
    bucketStart = -1;
  };
  for (const cue of cues) {
    if (bucketStart < 0) bucketStart = cue.start;
    bucket.push(cue.text);
    if (cue.start - bucketStart >= 25) flush();
  }
  flush();
  return out.join("\n");
}

export type TranscriptFailure = {
  reason: "blocked" | "no-captions";
  detail: string;
};

export class NoTranscriptError extends Error {
  readonly failure: TranscriptFailure;
  constructor(failure: TranscriptFailure) {
    super(failure.reason);
    this.name = "NoTranscriptError";
    this.failure = failure;
  }
}

type Track = { languageCode?: string; kind?: string; baseUrl?: string };

/** Manual Arabic first, then any Arabic, then English, then whatever exists. */
function pickTrack(tracks: Track[]): Track | null {
  const usable = tracks.filter((track) => typeof track.baseUrl === "string" && track.baseUrl);
  if (usable.length === 0) return null;
  const score = (track: Track): number => {
    const lang = (track.languageCode ?? "").toLowerCase();
    const auto = track.kind === "asr" ? 1 : 0;
    if (lang.startsWith("ar")) return auto; // 0 manual ar, 1 auto ar
    if (lang.startsWith("en")) return 2 + auto;
    return 4 + auto;
  };
  return [...usable].sort((a, b) => score(a) - score(b))[0] ?? null;
}

type Cue = { start: number; text: string };

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
}

/** json3, srv3/xml and vtt all show up depending on the client that answered. */
function parseCues(body: string): Cue[] {
  const trimmed = body.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("{")) {
    try {
      const data = JSON.parse(trimmed) as {
        events?: { tStartMs?: number; segs?: { utf8?: string }[] }[];
      };
      return (data.events ?? [])
        .map((event) => ({
          start: Math.round((event.tStartMs ?? 0) / 1000),
          text: (event.segs ?? [])
            .map((seg) => seg.utf8 ?? "")
            .join("")
            .replace(/\s+/g, " ")
            .trim(),
        }))
        .filter((cue) => cue.text.length > 0);
    } catch {
      return [];
    }
  }

  if (trimmed.includes("<text")) {
    const cues: Cue[] = [];
    const re = /<text[^>]*start="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g;
    for (const match of trimmed.matchAll(re)) {
      const text = decodeEntities(match[2] ?? "")
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (text) cues.push({ start: Math.round(Number(match[1] ?? 0)), text });
    }
    return cues;
  }

  // WebVTT
  const cues: Cue[] = [];
  let current = 0;
  for (const line of trimmed.split(/\r?\n/)) {
    const timing = line.match(/^(\d{2}):(\d{2}):(\d{2})[.,](\d{3})\s+-->/);
    if (timing) {
      current = Number(timing[1]) * 3600 + Number(timing[2]) * 60 + Number(timing[3]);
      continue;
    }
    const text = decodeEntities(line.replace(/<[^>]+>/g, "")).trim();
    if (text && !/^WEBVTT|^NOTE|^Kind:|^Language:/.test(text)) cues.push({ start: current, text });
  }
  return cues;
}

async function readCaption(baseUrl: string): Promise<Cue[]> {
  for (const format of ["&fmt=json3", "&fmt=srv3", ""]) {
    try {
      const response = await fetch(baseUrl + format, {
        headers: { "User-Agent": UA, "Accept-Language": "ar,en;q=0.9" },
        cache: "no-store",
      });
      if (!response.ok) continue;
      const body = await response.text();
      const cues = parseCues(body);
      if (cues.length > 0) return cues;
    } catch {
      // try the next format
    }
  }
  return [];
}

type PlayerAnswer = { tracks: Track[]; refused: boolean };

/**
 * The player endpoint, asked the way a browser asks it.
 *
 * `refused` is the difference between "this video has no captions" and
 * "youtube will not talk to this server". They are not the same message to the
 * reader, so they are not the same error either.
 */
async function playerTracks(id: string): Promise<PlayerAnswer> {
  const clients: { name: string; version: string; id: number; ua?: string }[] = [
    { name: "WEB", version: "2.20240726.00.00", id: 1 },
    {
      name: "ANDROID",
      version: "19.09.37",
      id: 3,
      ua: "com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip",
    },
  ];
  let refused = false;
  for (const client of clients) {
    try {
      const response = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": client.ua ?? UA,
          "X-Youtube-Client-Name": String(client.id),
          "X-Youtube-Client-Version": client.version,
        },
        body: JSON.stringify({
          context: {
            client: { clientName: client.name, clientVersion: client.version, hl: "ar", gl: "EG" },
          },
          videoId: id,
        }),
        cache: "no-store",
      });
      if (!response.ok) {
        refused = true;
        continue;
      }
      const data = (await response.json()) as {
        playabilityStatus?: { status?: string };
        captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: Track[] } };
      };
      const status = data.playabilityStatus?.status ?? "";
      if (status && status !== "OK") refused = true;
      const tracks = data.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
      if (tracks.length > 0) return { tracks, refused: false };
    } catch {
      refused = true;
    }
  }
  return { tracks: [], refused };
}

/** The watch page, whose HTML carries the same track list when it is served. */
async function pageTracks(id: string): Promise<Track[] | null> {
  try {
    const response = await fetch(`${watchUrl(id)}&hl=ar`, {
      headers: { "User-Agent": UA, "Accept-Language": "ar,en;q=0.9" },
      cache: "no-store",
    });
    if (!response.ok) return null;
    const html = await response.text();
    const match = html.match(/"captionTracks":(\[.*?\])\s*,\s*"/);
    if (!match?.[1]) return null;
    const tracks = JSON.parse(match[1]) as Track[];
    return tracks.length > 0 ? tracks : null;
  } catch {
    return null;
  }
}

/**
 * A transcript provider, used only when its key is set.
 *
 * YouTube's own endpoints refuse server traffic, so this is the reliable path
 * in production. One request per video; the answer is either JSON cues or a
 * plain text block, and both are handled.
 */
async function providerTranscript(id: string, key: string): Promise<Transcript | null> {
  try {
    const response = await fetch(
      `https://api.supadata.ai/v1/youtube/transcript?url=${encodeURIComponent(watchUrl(id))}`,
      { headers: { "x-api-key": key }, cache: "no-store" },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      lang?: string;
      content?: { text?: string; offset?: number; duration?: number }[] | string;
    };
    if (typeof data.content === "string") {
      const text = data.content.replace(/\s+/g, " ").trim();
      if (!text) return null;
      return {
        text,
        blocks: text,
        lang: data.lang ?? "",
        auto: false,
        segments: 0,
        durationSeconds: null,
      };
    }
    const items = data.content ?? [];
    const cues = items
      .map((item) => ({ start: Math.round((item.offset ?? 0) / 1000), text: (item.text ?? "").trim() }))
      .filter((cue) => cue.text.length > 0);
    if (cues.length === 0) return null;
    const last = items[items.length - 1];
    const end = last ? Math.round(((last.offset ?? 0) + (last.duration ?? 0)) / 1000) : null;
    return {
      text: cues.map((cue) => cue.text).join(" ").replace(/\s+/g, " ").trim(),
      blocks: toBlocks(cues),
      lang: data.lang ?? "",
      auto: false,
      segments: cues.length,
      durationSeconds: end,
    };
  } catch {
    return null;
  }
}

export function clock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  return h > 0 ? `${h}:${mm}:${String(s).padStart(2, "0")}` : `${mm}:${String(s).padStart(2, "0")}`;
}

/**
 * The transcript, from the first source that answers.
 *
 * Order matters: the provider (when configured) is the one that works from a
 * server, so it goes first; YouTube's own endpoints are tried after it and
 * still cover the cases where they are reachable.
 */
export async function fetchTranscript(id: string): Promise<Transcript> {
  const providerKey = process.env.YOUTUBE_TRANSCRIPT_API_KEY?.trim();
  if (providerKey) {
    const fromProvider = await providerTranscript(id, providerKey);
    if (fromProvider) return fromProvider;
  }

  const player = await playerTracks(id);
  let tracks = player.tracks;
  let refused = player.refused;
  if (tracks.length === 0) {
    const fromPage = await pageTracks(id);
    if (fromPage) {
      tracks = fromPage;
      refused = false;
    }
  }

  if (tracks.length === 0) {
    throw new NoTranscriptError({
      reason: refused ? "blocked" : "no-captions",
      detail: refused
        ? "youtube refused the request with its bot check"
        : "this video has no caption tracks",
    });
  }

  const track = pickTrack(tracks);
  if (!track?.baseUrl) {
    throw new NoTranscriptError({ reason: "no-captions", detail: "no usable caption track" });
  }

  const cues = await readCaption(track.baseUrl);
  if (cues.length === 0) {
    // A track that exists but answers with nothing is the same wall as a
    // refused player: youtube served the list and then withheld the words.
    throw new NoTranscriptError({
      reason: "blocked",
      detail: "the caption track answered with nothing",
    });
  }

  const last = cues[cues.length - 1];
  return {
    text: cues.map((cue) => cue.text).join(" ").replace(/\s+/g, " ").trim(),
    blocks: toBlocks(cues),
    lang: track.languageCode ?? "",
    auto: track.kind === "asr",
    segments: cues.length,
    durationSeconds: last ? last.start : null,
  };
}
