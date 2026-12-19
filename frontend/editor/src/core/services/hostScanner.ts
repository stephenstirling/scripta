import { PDFDocument } from "@cantoo/pdf-lib";
import { webViewHost, type WebViewHost } from "@app/services/webViewHost";

/**
 * Scanners Windows knows about (USB, or added in Windows Settings), reached through Scripta's own Windows
 * window. In a browser there is no such window and {@link hostScannersAvailable} is false.
 *
 * Contract with launcher/Scripta/HostScanner.cs, which must stay in step: requests are
 * `{ type: "scripta.scanners.list" | "scripta.scanners.describe" | "scripta.scanners.scan", requestId, ... }`;
 * each gets one `{ type: "scripta.scanners.reply", requestId, ok, result | error }`.
 */
export interface HostScannerInfo {
  id: string;
  name: string;
}

export interface HostScannerCapabilities {
  sources: string[];
  resolutions: number[];
}

export interface HostScanSettings {
  scannerId: string;
  source: string;
  resolution: number;
  colorMode: "color" | "gray" | "bw";
}

interface ScannedPage {
  url: string;
  resolution: number;
}

interface Reply {
  type: "scripta.scanners.reply";
  requestId: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

const POINTS_PER_INCH = 72;

let lastRequest = 0;

export function hostScannersAvailable(): boolean {
  return webViewHost() !== undefined;
}

export function isScannerReply(data: unknown): data is Reply {
  if (typeof data !== "object" || data === null) return false;
  const reply = data as Partial<Reply>;
  return reply.type === "scripta.scanners.reply" && typeof reply.requestId === "string" && typeof reply.ok === "boolean";
}

function ask<T>(host: WebViewHost, kind: "list" | "describe" | "scan", body: object = {}): Promise<T> {
  const requestId = `scan-${Date.now()}-${++lastRequest}`;
  return new Promise<T>((resolve, reject) => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (!isScannerReply(event.data) || event.data.requestId !== requestId) return;
      host.removeEventListener("message", onMessage);
      if (event.data.ok) resolve(event.data.result as T);
      else reject(new Error(event.data.error ?? "The scanner reported an error."));
    };
    host.addEventListener("message", onMessage);
    host.postMessage({ type: `scripta.scanners.${kind}`, requestId, ...body });
  });
}

function requireHost(): WebViewHost {
  const host = webViewHost();
  if (!host) throw new Error("Scanners connected to this PC can only be used from the Scripta app.");
  return host;
}

export function listHostScanners(): Promise<HostScannerInfo[]> {
  return ask(requireHost(), "list");
}

export function describeHostScanner(scannerId: string): Promise<HostScannerCapabilities> {
  return ask(requireHost(), "describe", { scannerId });
}

/** Scans every page the source gives and returns them as one PDF, each page sized to the paper it came from. */
export async function scanWithHostScanner(settings: HostScanSettings): Promise<Blob> {
  const { pages } = await ask<{ pages: ScannedPage[] }>(requireHost(), "scan", settings);
  return new Blob([(await pagesToPdf(pages)) as BlobPart], { type: "application/pdf" });
}

function isPng(bytes: Uint8Array): boolean {
  return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47; // "\x89PNG"
}

export async function pagesToPdf(pages: ScannedPage[]): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  for (const page of pages) {
    const response = await fetch(page.url);
    if (!response.ok) throw new Error(`A scanned page couldn't be read (${response.status}).`);
    await addImagePage(document, new Uint8Array(await response.arrayBuffer()), page.resolution);
  }
  return document.save();
}

/** Adds a page the size of a PNG or JPEG printed at `resolution` pixels per inch, filled by it. */
export async function addImagePage(document: PDFDocument, bytes: Uint8Array, resolution: number): Promise<void> {
  const image = isPng(bytes) ? await document.embedPng(bytes) : await document.embedJpg(bytes);
  const width = (image.width * POINTS_PER_INCH) / resolution;
  const height = (image.height * POINTS_PER_INCH) / resolution;
  document.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
}
