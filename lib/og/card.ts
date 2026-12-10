import { createCanvas, GlobalFonts, type SKRSContext2D } from "@napi-rs/canvas";

import { OG } from "@/lib/theme-colors";

/**
 * The share card, drawn with Skia so Arabic is shaped and joined properly.
 * Satori (next/og) shapes Arabic glyphs but spaces the words far apart, which
 * is why this is a canvas instead of an ImageResponse.
 */

export const CARD = { width: 1200, height: 630 };

const PAD = 64;
const RIGHT = CARD.width - PAD;
const LEFT = PAD;

const FONT_AR = "KashkoulArabic";
const FONT_MONO = "KashkoulMono";

let fontsReady: Promise<void> | null = null;

async function loadFonts(origin: string): Promise<void> {
  if (!fontsReady) {
    fontsReady = (async () => {
      const [arabic, mono] = await Promise.all([
        fetch(`${origin}/fonts/Cairo.ttf`).then((res) => res.arrayBuffer()),
        fetch(`${origin}/fonts/JetBrainsMono-Medium.ttf`).then((res) => res.arrayBuffer()),
      ]);
      GlobalFonts.register(Buffer.from(arabic), FONT_AR);
      GlobalFonts.register(Buffer.from(mono), FONT_MONO);
    })().catch((error) => {
      fontsReady = null;
      throw error;
    });
  }
  return fontsReady;
}

/** Greedy wrap by measured width; the last line gets an ellipsis if it overflows. */
function wrap(ctx: SKRSContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let index = 0;

  while (index < words.length && lines.length < maxLines) {
    let line = words[index] ?? "";
    index += 1;
    while (index < words.length) {
      const next = `${line} ${words[index] ?? ""}`;
      if (ctx.measureText(next).width > maxWidth) break;
      line = next;
      index += 1;
    }
    lines.push(line);
  }

  const lastIndex = lines.length - 1;
  if (index < words.length && lastIndex >= 0) {
    let last = lines[lastIndex] ?? "";
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lastIndex] = `${last.trimEnd()}…`;
  }

  return lines;
}

function pill(ctx: SKRSContext2D, text: string, right: number, y: number): number {
  ctx.font = `500 15px ${FONT_MONO}`;
  const width = ctx.measureText(text).width + 28;
  const height = 34;
  const x = right - width;

  ctx.beginPath();
  ctx.roundRect(x, y, width, height, height / 2);
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  ctx.fill();
  ctx.strokeStyle = OG.rule;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = OG.inkSoft;
  ctx.textAlign = "center";
  ctx.direction = "ltr";
  ctx.fillText(text, x + width / 2, y + 22);
  ctx.direction = "rtl";

  return x - 10;
}

export type CardInput = {
  title: string;
  summary: string;
  tags: string[];
  /** Mono, LTR, top left. The entry date; empty on the home card. */
  meta?: string;
  /** Arabic, top left. The home card's label. Optional. */
  kicker?: string;
};

export async function renderCard(origin: string, input: CardInput): Promise<ArrayBuffer> {
  await loadFonts(origin);

  const canvas = createCanvas(CARD.width, CARD.height);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = OG.paper;
  ctx.fillRect(0, 0, CARD.width, CARD.height);

  // ---- wordmark, top right: the crimson bar, then كشكول, then the latin name
  ctx.fillStyle = OG.accent;
  ctx.beginPath();
  ctx.roundRect(RIGHT - 4, 62, 4, 30, 2);
  ctx.fill();

  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.fillStyle = OG.ink;
  ctx.font = `700 30px ${FONT_AR}`;
  ctx.fillText("كشكول", RIGHT - 18, 90);

  ctx.font = `500 12px ${FONT_MONO}`;
  ctx.fillStyle = OG.inkSoft;
  ctx.fillText("KASHKOUL", RIGHT - 18, 112);

  // ---- top left: the mono meta line, and an Arabic kicker under it
  ctx.textAlign = "left";
  ctx.fillStyle = OG.inkSoft;
  if (input.meta) {
    ctx.direction = "ltr";
    ctx.font = `500 15px ${FONT_MONO}`;
    ctx.fillText(input.meta, LEFT, 90);
  }
  if (input.kicker) {
    ctx.direction = "rtl";
    ctx.font = `400 17px ${FONT_AR}`;
    ctx.fillText(input.kicker, LEFT, input.meta ? 118 : 90);
  }

  // ---- title and summary, centred in the band between header and footer
  const titleWidth = CARD.width - PAD * 2;
  const TITLE_LINE = 72;
  const SUMMARY_LINE = 40;

  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.font = `700 52px ${FONT_AR}`;
  const titleLines = wrap(ctx, input.title, titleWidth, 3);
  ctx.font = `400 26px ${FONT_AR}`;
  const summaryLines = wrap(ctx, input.summary, titleWidth - 40, 2);

  const block = titleLines.length * TITLE_LINE + 8 + summaryLines.length * SUMMARY_LINE;
  const band = { top: 168, bottom: 500 };
  let baseline = band.top + Math.max(0, (band.bottom - band.top - block) / 2) + 40;

  ctx.fillStyle = OG.ink;
  ctx.font = `700 52px ${FONT_AR}`;
  for (const line of titleLines) {
    ctx.fillText(line, RIGHT, baseline);
    baseline += TITLE_LINE;
  }

  baseline += 8;
  ctx.fillStyle = OG.inkSoft;
  ctx.font = `400 26px ${FONT_AR}`;
  for (const line of summaryLines) {
    ctx.fillText(line, RIGHT, baseline);
    baseline += SUMMARY_LINE;
  }

  // ---- footer: hairline, tags on the right, domain on the left
  const ruleY = 524;
  ctx.fillStyle = OG.rule;
  ctx.fillRect(LEFT, ruleY, CARD.width - PAD * 2, 1);

  let pillRight = RIGHT;
  for (const tag of input.tags.slice(0, 4)) {
    if (pillRight < LEFT + 320) break;
    pillRight = pill(ctx, tag, pillRight, ruleY + 26);
  }

  ctx.direction = "ltr";
  ctx.textAlign = "left";
  ctx.font = `500 16px ${FONT_MONO}`;
  ctx.fillStyle = OG.inkSoft;
  ctx.fillText("kashkouly.vercel.app", LEFT, ruleY + 48);

  const png = canvas.toBuffer("image/png");
  const bytes = new ArrayBuffer(png.byteLength);
  new Uint8Array(bytes).set(png);
  return bytes;
}
