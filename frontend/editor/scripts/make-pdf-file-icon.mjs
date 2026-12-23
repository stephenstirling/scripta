// Draws the icon Windows shows for PDF files that Scripta opens (launcher/Scripta/ScriptaPdf.ico, which the installer
// gives the Scripta.PDF file type): a white page with a folded corner, an indigo band with "PDF" and an amber edge, and
// logo C's amber and lavender bars as its text lines. Each size is drawn on its own pixel grid rather than shrunk from
// the large one; at 16 and 20 px it is only the page and the band, since "PDF" can't be read there. The thin edge keeps
// the white page visible on a light desktop. The app itself keeps logo C (make-brand-icons.mjs).
//
// Usage (from frontend/): node editor/scripts/make-pdf-file-icon.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(REPO, "launcher/Scripta/ScriptaPdf.ico");

const INDIGO = "#3F3A9E";
const AMBER = "#FFB547";
const LAVENDER = "#C9C6F2";
const EDGE = "#6E6C8E";
const FOLD = "#E4E3F1";

export const SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];

// The page per size: left, top, width, height, fold, edge width.
const PAGE = {
  16: [2, 0, 12, 16, 4, 1],
  20: [3, 1, 14, 18, 5, 1],
  24: [3, 1, 18, 22, 6, 1],
  32: [4, 1, 24, 30, 8, 1],
  40: [5, 1, 30, 38, 10, 1],
  48: [6, 2, 36, 44, 11, 1],
  64: [8, 2, 48, 60, 14, 1],
  96: [12, 3, 72, 90, 21, 1.5],
  128: [16, 4, 96, 120, 28, 2],
  256: [32, 8, 192, 240, 56, 4],
};

// "PDF" per size: letter height, stroke, letter width, gap.
const TEXT = {
  24: [6, 2, 4, 1],
  32: [8, 2, 5, 1],
  40: [10, 2, 6, 2],
  48: [11, 3, 7, 2],
  64: [15, 4, 10, 2],
  96: [22, 5, 14, 3],
  128: [30, 7, 19, 4],
  256: [60, 13, 38, 8],
};

function pagePath(x, y, w, h, f, rad) {
  const x1 = x + w;
  const y1 = y + h;
  return `M${x + rad},${y} H${x1 - f} L${x1},${y + f} V${y1 - rad} Q${x1},${y1} ${x1 - rad},${y1} H${x + rad} Q${x},${y1} ${x},${y1 - rad} V${y + rad} Q${x},${y} ${x + rad},${y} Z`;
}

/** Block letters P, D, F on whole pixels, drawn here rather than taken from a font. */
function letters(x, y, w, h, t, g, fill) {
  const out = [];
  const rect = (a, b, c, d) => out.push(`<rect x="${a}" y="${b}" width="${c}" height="${d}" fill="${fill}"/>`);
  // A shape with its right side rounded, hollowed out by holeT.
  const rounded = (a, b, c, d, r, holeT) => {
    const outer = `M${a},${b} H${a + c - r} A${r},${r} 0 0 1 ${a + c},${b + r} V${b + d - r} A${r},${r} 0 0 1 ${a + c - r},${b + d} H${a} Z`;
    const ri = Math.max(r - holeT, 0);
    const [ia, ib, ic, id] = [a + holeT, b + holeT, c - 2 * holeT, d - 2 * holeT];
    const inner =
      ic > 0 && id > 0
        ? `M${ia},${ib} H${ia + ic - ri} ${ri ? `A${ri},${ri} 0 0 1 ${ia + ic},${ib + ri}` : `H${ia + ic}`} V${ib + id - ri} ${ri ? `A${ri},${ri} 0 0 1 ${ia + ic - ri},${ib + id}` : `V${ib + id}`} H${ia} Z`
        : "";
    out.push(`<path fill-rule="evenodd" d="${outer} ${inner}" fill="${fill}"/>`);
  };
  const big = h >= 10;
  const bowl = Math.round(h * 0.62);
  rect(x, y, t, h);
  rounded(x, y, w, bowl, big ? Math.min(bowl / 2, w / 2) : 1, t);
  const dx = x + w + g;
  rounded(dx, y, w, h, big ? Math.min(h / 2.4, w * 0.6) : 1, t);
  const fx = dx + w + g;
  rect(fx, y, t, h);
  rect(fx, y, w, t);
  rect(fx, y + Math.round((h - t) * 0.5), Math.max(t, Math.round(w * 0.8)), t);
  return out.join("");
}

/** The icon's drawing at size s, as SVG. */
export function pdfFileIcon(s) {
  const [x, y, w, h, f, e] = PAGE[s];
  const rad = s >= 48 ? Math.max(1, s / 48) : 0;
  const half = e / 2;
  const x1 = x + w;
  const parts = [
    `<path d="${pagePath(x + half, y + half, w - e, h - e, f - half * 0.6, rad)}" fill="#FFFFFF" stroke="${EDGE}" stroke-width="${e}" stroke-linejoin="round"/>`,
    `<path d="M${x1 - f},${y + half} V${y + f - (s >= 48 ? rad : 0)} ${s >= 48 ? `Q${x1 - f},${y + f} ${x1 - f + rad},${y + f}` : ""} H${x1 - half} Z" fill="${FOLD}" stroke="${EDGE}" stroke-width="${e}" stroke-linejoin="round"/>`,
  ];
  const ix = x + e;
  const iw = w - 2 * e;
  if (s <= 20) {
    const bandTop = y + Math.round(h * 0.5);
    const bandH = s === 16 ? 5 : 6;
    parts.push(`<rect x="${ix}" y="${bandTop}" width="${iw}" height="${bandH}" fill="${INDIGO}"/>`);
    parts.push(`<rect x="${ix}" y="${bandTop + bandH}" width="${iw}" height="1" fill="${AMBER}"/>`);
  } else {
    const [th, tt, tw, tg] = TEXT[s];
    const pad = Math.max(2, Math.round(th * 0.32));
    const bandH = th + 2 * pad;
    const amberH = Math.max(1, Math.round(s / 32));
    const bandTop = y + h - e - Math.max(2, Math.round(h * 0.1)) - amberH - bandH;
    parts.push(`<rect x="${ix}" y="${bandTop}" width="${iw}" height="${bandH}" fill="${INDIGO}"/>`);
    parts.push(`<rect x="${ix}" y="${bandTop + bandH}" width="${iw}" height="${amberH}" fill="${AMBER}"/>`);
    const textWidth = 3 * tw + 2 * tg;
    parts.push(letters(x + Math.round((w - textWidth) / 2), bandTop + pad, tw, th, tt, tg, "#FFFFFF"));
    // Logo C's bars as the page's text lines, above the band, where they fit.
    const barH = Math.max(2, Math.round(s / 16));
    const lx = x + Math.round(w * 0.18);
    const gap = Math.max(2, Math.round(barH * 0.9));
    const rr = s >= 48 ? barH / 2 : 0;
    const y0 = y + Math.max(e + 2, Math.round(h * 0.17));
    const y1 = y0 + barH + gap;
    const room = bandTop - Math.max(2, Math.round(s / 24));
    if (y0 + barH <= room)
      parts.push(`<rect x="${lx}" y="${y0}" width="${Math.min(Math.round(w * 0.5), x1 - f - gap - lx)}" height="${barH}" rx="${rr}" fill="${AMBER}"/>`);
    if (y1 + barH <= room)
      parts.push(`<rect x="${lx}" y="${y1}" width="${Math.round(w * 0.36)}" height="${barH}" rx="${rr}" fill="${LAVENDER}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">${parts.join("")}</svg>`;
}

/** One icon image the classic way: a 32-bit bitmap, rows from the bottom, with an all-clear AND mask. */
function dib(size, rgba) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const bgra = Buffer.alloc(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const from = ((size - 1 - row) * size + col) * 4;
      const to = (row * size + col) * 4;
      bgra[to] = rgba[from + 2];
      bgra[to + 1] = rgba[from + 1];
      bgra[to + 2] = rgba[from];
      bgra[to + 3] = rgba[from + 3];
    }
  }
  return Buffer.concat([header, bgra, Buffer.alloc(Math.ceil(size / 32) * 4 * size)]);
}

/** A Windows .ico: bitmaps up to 128 px and a PNG at 256 px, as Scripta.ico is made. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, bytes }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, entry);
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(bytes.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += bytes.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.bytes)]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const images = [];
  for (const size of SIZES) {
    const svg = pdfFileIcon(size);
    if (size >= 256) {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
      images.push({ size, bytes: await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } }) });
    } else {
      // The browser's canvas gives the exact pixels, which a screenshot of a tiny viewport may not.
      await page.setContent("<html><body></body></html>");
      const rgba = await page.evaluate(
        async ({ svg, size }) => {
          const image = new Image();
          image.src = "data:image/svg+xml;base64," + btoa(svg);
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = size;
          const context = canvas.getContext("2d");
          context.drawImage(image, 0, 0, size, size);
          return Array.from(context.getImageData(0, 0, size, size).data);
        },
        { svg, size },
      );
      images.push({ size, bytes: dib(size, Buffer.from(rgba)) });
    }
  }
  await browser.close();
  const bytes = ico(images);
  fs.writeFileSync(OUT, bytes);
  console.log(`${path.relative(REPO, OUT)}  ${bytes.length} bytes, sizes ${SIZES.join(", ")}`);
}
