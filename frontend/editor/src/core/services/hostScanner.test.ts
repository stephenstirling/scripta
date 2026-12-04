import { afterEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "@cantoo/pdf-lib";
import { hostScannersAvailable, isScannerReply, listHostScanners, pagesToPdf } from "@app/services/hostScanner";

// A 1x1 white PNG.
const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAG7buVgAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);

type Listener = (event: MessageEvent<unknown>) => void;

function fakeHost(answer: (message: { type: string; requestId: string }) => unknown) {
  const listeners = new Set<Listener>();
  const host = {
    postMessage: vi.fn((message: { type: string; requestId: string }) => {
      queueMicrotask(() => {
        for (const listener of [...listeners]) listener({ data: answer(message) } as MessageEvent<unknown>);
      });
    }),
    addEventListener: (_: "message", listener: Listener) => listeners.add(listener),
    removeEventListener: (_: "message", listener: Listener) => listeners.delete(listener),
  };
  (window as unknown as { chrome: unknown }).chrome = { webview: host };
  return { host, listeners };
}

afterEach(() => {
  delete (window as unknown as { chrome?: unknown }).chrome;
  vi.unstubAllGlobals();
});

describe("hostScanner", () => {
  it("is only available inside the Scripta window", () => {
    expect(hostScannersAvailable()).toBe(false);
    fakeHost(() => null);
    expect(hostScannersAvailable()).toBe(true);
  });

  it("recognises only well-formed replies", () => {
    expect(isScannerReply({ type: "scripta.scanners.reply", requestId: "1", ok: true })).toBe(true);
    expect(isScannerReply({ type: "scripta.openFiles", requestId: "1", ok: true })).toBe(false);
    expect(isScannerReply({ type: "scripta.scanners.reply", ok: true })).toBe(false);
    expect(isScannerReply(null)).toBe(false);
  });

  it("matches each reply to its request and stops listening", async () => {
    const { host, listeners } = fakeHost((message) => ({
      type: "scripta.scanners.reply",
      requestId: message.requestId,
      ok: true,
      result: [{ id: "wia-1", name: "Canon LiDE 400" }],
    }));
    await expect(listHostScanners()).resolves.toEqual([{ id: "wia-1", name: "Canon LiDE 400" }]);
    expect(host.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "scripta.scanners.list" }));
    expect(listeners.size).toBe(0);
  });

  it("turns a failed reply into the host's own message", async () => {
    fakeHost((message) => ({
      type: "scripta.scanners.reply",
      requestId: message.requestId,
      ok: false,
      error: "The document feeder is empty.",
    }));
    await expect(listHostScanners()).rejects.toThrow("The document feeder is empty.");
  });

  it("sizes each PDF page from the image's pixels and the scan resolution", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(PNG)),
    );
    const bytes = await pagesToPdf([
      { url: "https://scripta.files/a", resolution: 72 },
      { url: "https://scripta.files/b", resolution: 600 },
    ]);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 1, height: 1 });
    expect(pdf.getPage(1).getWidth()).toBeCloseTo(0.12);
  });
});
