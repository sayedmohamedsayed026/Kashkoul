#!/usr/bin/env node
/**
 * The home-screen icon, drawn from the same three things the site is made of:
 * the charcoal page, the pink accent bar and the first letter of the wordmark.
 *
 * The wordmark itself does not survive at 60px, which is the size a phone
 * actually shows; the bar plus one letter does. Run with `node scripts/build-icons.mjs`
 * after changing the palette in styles/kashkoul-tokens.css.
 */
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const OUT = join(ROOT, "public", "icons");

// The palette, copied from styles/kashkoul-tokens.css (dark, the primary skin).
const PAPER = "#18181B"; // paper-sunk: the card the mark sits on
const INK = "#F5F2F0"; // headings and body
const ACCENT = "#BB405C"; // the margin bar

GlobalFonts.register(readFileSync(join(ROOT, "public", "fonts", "Cairo.ttf")), "KashkoulCairo");

/**
 * One icon. `safe` shrinks the mark into the maskable safe zone: Android may
 * crop a maskable icon to a circle, so everything that matters stays inside
 * the middle 80%.
 */
function render(size, { safe = 1, background = true } = {}) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d");

  if (background) {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, size, size);
  }

  const letter = "ك";
  const fontSize = size * 0.74 * safe;
  ctx.font = `700 ${fontSize}px KashkoulCairo`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // Centre the ink, not the line box: Arabic metrics leave a lot of air below.
  const metrics = ctx.measureText(letter);
  const ascent = metrics.actualBoundingBoxAscent;
  const descent = metrics.actualBoundingBoxDescent;
  const inkHeight = ascent + descent;
  const baseline = size / 2 + (ascent - descent) / 2;

  // Centre the ink, not the advance width: Arabic glyphs carry wide side
  // bearings, and centring the box leaves the mark visibly off to one side.
  const inkLeft = metrics.actualBoundingBoxLeft;
  const inkRight = metrics.actualBoundingBoxRight;
  const inkWidth = inkLeft + inkRight;

  const barWidth = Math.max(2, size * 0.042 * safe);
  const barHeight = inkHeight * 0.74;
  const gap = fontSize * 0.1;
  const groupLeft = (size - (inkWidth + gap + barWidth)) / 2;

  ctx.fillStyle = INK;
  ctx.fillText(letter, groupLeft + inkLeft, baseline);

  // The accent bar, rounded like the wordmark's.
  ctx.fillStyle = ACCENT;
  const barX = groupLeft + inkWidth + gap;
  const barY = size / 2 - barHeight / 2;
  ctx.beginPath();
  ctx.roundRect(barX, barY, barWidth, barHeight, barWidth / 2);
  ctx.fill();

  return canvas;
}

function save(canvas, name) {
  writeFileSync(join(OUT, name), canvas.toBuffer("image/png"));
  console.log(`icons  ${name}  ${canvas.width}x${canvas.height}`);
}

mkdirSync(OUT, { recursive: true });

// purpose "any": what a browser tab, a bookmark and Android's legacy path use.
save(render(512), "icon-512.png");
save(render(192), "icon-192.png");

// purpose "maskable": full bleed, mark inside the safe zone.
save(render(512, { safe: 0.78 }), "icon-maskable-512.png");

// iOS reads this one and rounds the corners itself, so it stays full bleed.
save(render(180), "apple-touch-icon.png");

// The tab icon, and the .ico browsers ask for by name.
save(render(32), "favicon-32.png");
save(render(16), "favicon-16.png");
const ico32 = render(32).toBuffer("image/png");
const ico16 = render(16).toBuffer("image/png");
writeFileSync(join(OUT, "favicon.ico"), icoPng([{ size: 16, png: ico16 }, { size: 32, png: ico32 }]));
console.log("icons  favicon.ico  16+32");

/** A PNG-in-ICO container: every browser that asks for favicon.ico reads this. */
function icoPng(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // 1 = icon
  header.writeUInt16LE(images.length, 4);

  const entries = [];
  let offset = 6 + images.length * 16;
  for (const image of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(image.size >= 256 ? 0 : image.size, 0);
    entry.writeUInt8(image.size >= 256 ? 0 : image.size, 1);
    entry.writeUInt8(0, 2); // palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // colour planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(image.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += image.png.length;
    entries.push(entry);
  }

  return Buffer.concat([header, ...entries, ...images.map((image) => image.png)]);
}
