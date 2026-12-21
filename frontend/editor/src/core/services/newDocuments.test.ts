import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Blob as NodeBlob, File as NodeFile } from "node:buffer";
import { PDFDocument } from "@cantoo/pdf-lib";
import {
  blankPdf,
  imageToPdf,
  readClipboard,
  untitledName,
} from "@app/services/newDocuments";

// A 1x1 white PNG.
const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAG7buVgAAAABJRU5ErkJggg==",
  ),
  (c) => c.charCodeAt(0),
);

function clipboardItem(parts: Record<string, Blob>): ClipboardItem {
  return {
    types: Object.keys(parts),
    getType: async (type: string) => parts[type],
  } as unknown as ClipboardItem;
}

function stubClipboard(read: () => Promise<ClipboardItem[]>) {
  vi.stubGlobal("navigator", { ...navigator, clipboard: { read } });
}

// jsdom's Blob reads bytes made in Node's realm as text and has no text(); Node's behaves as a browser's does.
beforeEach(() => {
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal("File", NodeFile);
});
afterEach(() => vi.unstubAllGlobals());

describe("newDocuments", () => {
  it("names a new document after the untitled ones already open", () => {
    expect(untitledName([])).toBe("Untitled.pdf");
    expect(untitledName(["report.pdf", "untitled.pdf"])).toBe("Untitled 2.pdf");
    expect(untitledName(["Untitled.pdf", "Untitled 2.pdf"])).toBe(
      "Untitled 3.pdf",
    );
  });

  it("makes a blank A4 page", async () => {
    const file = await blankPdf("Untitled.pdf");
    expect(file.name).toBe("Untitled.pdf");
    expect(file.type).toBe("application/pdf");
    const pdf = await PDFDocument.load(
      new Uint8Array(await file.arrayBuffer()),
    );
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28);
  });

  it("lays a pasted picture out at screen resolution", async () => {
    const file = await imageToPdf(
      new Blob([PNG], { type: "image/png" }),
      "Untitled.pdf",
    );
    const pdf = await PDFDocument.load(
      new Uint8Array(await file.arrayBuffer()),
    );
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(0.75);
  });

  it("prefers a picture on the clipboard to text", async () => {
    const image = new Blob([PNG], { type: "image/png" });
    stubClipboard(async () => [
      clipboardItem({
        "text/plain": new Blob(["caption"]),
        "image/png": image,
      }),
    ]);
    expect(await readClipboard()).toEqual({ kind: "image", image });
  });

  it("takes text when that is all there is, but not blank text", async () => {
    stubClipboard(async () => [
      clipboardItem({ "text/plain": new Blob(["Hello"]) }),
    ]);
    expect(await readClipboard()).toEqual({ kind: "text", text: "Hello" });
    stubClipboard(async () => [
      clipboardItem({ "text/plain": new Blob(["  \n"]) }),
    ]);
    expect(await readClipboard()).toBeNull();
  });

  it("finds nothing when the clipboard can't be read", async () => {
    stubClipboard(async () => {
      throw new DOMException("Read permission denied.", "NotAllowedError");
    });
    expect(await readClipboard()).toBeNull();
  });
});
