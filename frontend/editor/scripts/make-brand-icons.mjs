// Renders every bitmap copy of Scripta's logo from the one drawing, src/core/assets/brand/scripta-logo.svg: the
// app's icon (launcher/Scripta/Scripta.ico, which the installer, shortcuts and file types use too), the Explorer
// menu's package logo, the favicons, web-app icons and Windows tiles, the picture stamped on certificate signatures,
// and the lockup on link previews, including the mark already drawn into each tool's preview card. SVG copies of the
// mark are edited by hand; this only makes the bitmaps.
//
// Usage (from frontend/): node editor/scripts/make-brand-icons.mjs [--integra <path to the integra repo>]
// --integra also writes the icons Integra's catalogue shows for Scripta.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../..");
const at = (...parts) => path.join(REPO, ...parts);
const LOGO = fs.readFileSync(at("frontend/editor/src/core/assets/brand/scripta-logo.svg"), "utf8");
const LOCKUP = fs.readFileSync(at("frontend/editor/src/core/assets/brand/modern-logo/ScriptaLogoBlackText.svg"), "utf8");

const integraAt = process.argv.indexOf("--integra");
const integra = integraAt > 0 ? path.resolve(process.argv[integraAt + 1]) : null;

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

/** The drawing at width x height, on a transparent background, as PNG bytes. */
async function render(svg, width, height = width, inner = null) {
  await page.setViewportSize({ width: Math.max(width, 64), height: Math.max(height, 64) });
  const [w, h] = inner ?? [width, height];
  const sized = svg.replace(/<svg\b[^>]*>/, (open) =>
    open.replace(/\s(width|height)="[^"]*"/g, "").replace(/^<svg/, `<svg width="${w}" height="${h}"`),
  );
  // Chromium keeps a minimum viewport, so the drawing is placed by hand rather than centred in it.
  const left = (width - w) / 2;
  const top = (height - h) / 2;
  await page.setContent(
    `<html><body style="margin:0;background:transparent"><div style="position:fixed;left:${left}px;top:${top}px;width:${w}px;height:${h}px">${sized}</div></body></html>`,
  );
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width, height } });
}

/** The logo's pixels at size x size, as RGBA rows from the top, drawn by the browser's canvas. */
async function pixels(size) {
  await page.setContent("<html><body></body></html>");
  const data = await page.evaluate(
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
    { svg: LOGO, size },
  );
  return Buffer.from(data);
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
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = ((size - 1 - y) * size + x) * 4;
      const to = (y * size + x) * 4;
      bgra[to] = rgba[from + 2];
      bgra[to + 1] = rgba[from + 1];
      bgra[to + 2] = rgba[from];
      bgra[to + 3] = rgba[from + 3];
    }
  }
  const maskRow = Math.ceil(size / 32) * 4;
  return Buffer.concat([header, bgra, Buffer.alloc(maskRow * size)]);
}

/**
 * A Windows .ico: bitmaps up to 128 px and a PNG at 256 px, the layout Windows' own icons use and every reader
 * (Explorer, .NET, Inno Setup) understands.
 */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, entry);
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.png)]);
}

/** A macOS .icns with the PNG sizes browsers and Finder use. */
function icns(images) {
  const types = { 128: "ic07", 256: "ic08", 512: "ic09" };
  const chunks = images.map(({ size, png }) => {
    const head = Buffer.alloc(8);
    head.write(types[size], 0, "ascii");
    head.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([head, png]);
  });
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(8);
  head.write("icns", 0, "ascii");
  head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
}

const pngs = new Map();
const png = async (size) => {
  if (!pngs.has(size)) pngs.set(size, await render(LOGO, size));
  return pngs.get(size);
};
// One page renders everything, so one drawing at a time.
const icoOf = async (sizes) => {
  const images = [];
  for (const size of sizes) images.push({ size, png: size >= 256 ? await png(size) : dib(size, await pixels(size)) });
  return ico(images);
};
const write = (file, bytes) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes);
  console.log(`${path.relative(REPO, file)}  ${bytes.length} bytes`);
};

write(at("launcher/Scripta/Scripta.ico"), await icoOf([16, 20, 24, 32, 40, 48, 64, 96, 128, 256]));
write(at("launcher/ScriptaShell/Identity/Scripta.png"), await png(150));

const engineStatic = "app/core/src/main/resources/static";
write(at(engineStatic, "favicon.ico"), await icoOf([16, 32, 48]));
write(at(engineStatic, "favicon-16x16.png"), await png(16));
write(at(engineStatic, "favicon-32x32.png"), await png(32));
write(at(engineStatic, "apple-touch-icon.png"), await png(180));
write(at(engineStatic, "favicon.icns"), icns([{ size: 128, png: await png(128) }, { size: 256, png: await png(256) }, { size: 512, png: await png(512) }]));

write(at("frontend/editor/public/favicon.png"), await png(256));
write(at("frontend/editor/public/android-chrome-192x192.png"), await png(192));
write(at("frontend/editor/public/android-chrome-512x512.png"), await png(512));
const modernLogo = "frontend/editor/src/core/assets/brand/modern-logo";
write(at(modernLogo, "favicon.ico"), await icoOf([16, 32, 48]));
write(at(modernLogo, "logo192.png"), await png(192));
write(at(modernLogo, "logo512.png"), await png(512));

// The lockup keeps the old picture's 295 x 130 canvas, the mark and name 78 px high.
write(at("frontend/editor/scripts/og-assets/scripta-lockup.png"), await render(LOCKUP, 295, 130, [255, 78]));

// Windows tiles: the logo centred, as large as the tile's shorter side allows.
for (const [w, h] of [[70, 70], [144, 144], [150, 150], [310, 150], [310, 310]]) {
  const side = Math.min(w, h);
  write(at(`frontend/editor/public/mstile-${w}x${h}.png`), await render(LOGO, w, h, [side, side]));
}

// The visible stamp CertSignController puts on a certificate signature when the signer picks Scripta's logo.
write(at(engineStatic, "images/signature.png"), await png(512));

// Each tool's link-preview card (public/og_images) was drawn once from its own title, description and icon; only its
// corner mark changes here. The old mark sat in a 43 x 55 box at (925, 59) on white, with the name starting at x 991,
// so a white patch over that box and the new tile centred on it leave the name and the tagline untouched.
const cardMark = await png(64);
const cards = fs
  .readdirSync(at("frontend/editor/public/og_images"), { recursive: true })
  .filter((name) => name.endsWith(".png"))
  .map((name) => at("frontend/editor/public/og_images", name));
for (const card of cards) {
  const bytes = await page.evaluate(
    async ({ card, mark }) => {
      const load = async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return image;
      };
      const [cardImage, markImage] = await Promise.all([load(card), load(mark)]);
      const canvas = document.createElement("canvas");
      canvas.width = cardImage.width;
      canvas.height = cardImage.height;
      const context = canvas.getContext("2d");
      context.drawImage(cardImage, 0, 0);
      context.fillStyle = "#ffffff";
      context.fillRect(918, 52, 58, 70);
      context.drawImage(markImage, 915, 55, 64, 64);
      return canvas.toDataURL("image/png");
    },
    {
      card: `data:image/png;base64,${fs.readFileSync(card).toString("base64")}`,
      mark: `data:image/png;base64,${cardMark.toString("base64")}`,
    },
  );
  write(card, Buffer.from(bytes.split(",")[1], "base64"));
}

if (integra) {
  write(path.join(integra, "src/Integra/Assets/Apps/scripta.png"), await png(256));
  write(path.join(integra, "src/Integra/Assets/Apps/scripta-48.png"), await png(48));
}

await browser.close();
