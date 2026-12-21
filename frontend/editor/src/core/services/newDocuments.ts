import { PDFDocument, PageSizes } from "@cantoo/pdf-lib";
import apiClient from "@app/services/apiClient";
import { addImagePage } from "@app/services/hostScanner";
import { CONVERSION_ENDPOINTS } from "@app/constants/convertConstants";

// A picture copied from the screen carries no resolution; Windows lays the screen out at 96 pixels per inch.
const SCREEN_RESOLUTION = 96;

/** "Untitled.pdf", or the first of "Untitled 2.pdf", "Untitled 3.pdf"… that no open document is called. */
export function untitledName(taken: Iterable<string>): string {
  const names = new Set(Array.from(taken, (name) => name.toLowerCase()));
  for (let n = 1; ; n++) {
    const name = n === 1 ? "Untitled.pdf" : `Untitled ${n}.pdf`;
    if (!names.has(name.toLowerCase())) return name;
  }
}

export async function blankPdf(name: string): Promise<File> {
  const document = await PDFDocument.create();
  document.addPage(PageSizes.A4);
  return pdfFile(await document.save(), name);
}

/** One page the picture's size. PNG and JPEG only, which is what the clipboard gives a page. */
export async function imageToPdf(image: Blob, name: string): Promise<File> {
  const document = await PDFDocument.create();
  await addImagePage(
    document,
    new Uint8Array(await image.arrayBuffer()),
    SCREEN_RESOLUTION,
  );
  return pdfFile(await document.save(), name);
}

/**
 * Lays the text out with the engine's document converter rather than here: pdf-lib's built-in fonts can't draw
 * most scripts. The byte order mark tells the converter the text is UTF-8.
 */
export async function textToPdf(text: string, name: string): Promise<File> {
  const form = new FormData();
  form.append(
    "fileInput",
    new File(["﻿" + text], "clipboard.txt", { type: "text/plain" }),
  );
  const response = await apiClient.post<Blob>(
    CONVERSION_ENDPOINTS["office-pdf"],
    form,
    { responseType: "blob" },
  );
  return new File([response.data], name, { type: "application/pdf" });
}

export type ClipboardContent =
  | { kind: "image"; image: Blob }
  | { kind: "text"; text: string };

/**
 * What on the clipboard can become a PDF, a picture before text; null when there is neither, or the page may not
 * read the clipboard.
 */
export async function readClipboard(): Promise<ClipboardContent | null> {
  let items: ClipboardItems;
  try {
    items = await navigator.clipboard.read();
  } catch {
    return null;
  }
  for (const item of items) {
    const type = item.types.find(
      (t) => t === "image/png" || t === "image/jpeg",
    );
    if (type) return { kind: "image", image: await item.getType(type) };
  }
  for (const item of items) {
    if (!item.types.includes("text/plain")) continue;
    const text = await (await item.getType("text/plain")).text();
    if (text.trim()) return { kind: "text", text };
  }
  return null;
}

function pdfFile(bytes: Uint8Array, name: string): File {
  return new File([bytes as BlobPart], name, { type: "application/pdf" });
}
