import { afterEach, describe, expect, it, vi } from "vitest";
import { canExitApp, changeHostPrinter, exitApp, isPrinterReply, openIntegra } from "@app/services/hostWindow";

type Listener = (event: MessageEvent<unknown>) => void;

afterEach(() => {
  delete (window as unknown as { chrome?: unknown }).chrome;
});

describe("hostWindow Integra updates", () => {
  it("does nothing outside the Scripta window", () => {
    expect(() => openIntegra()).not.toThrow();
  });

  it("asks the Windows host to open Integra on its Updates page", () => {
    const postMessage = vi.fn();
    (window as unknown as { chrome: unknown }).chrome = {
      webview: { postMessage, addEventListener: vi.fn(), removeEventListener: vi.fn() },
    };

    openIntegra();

    expect(postMessage).toHaveBeenCalledWith({ type: "scripta.openIntegra" });
  });
});

describe("hostWindow printer", () => {
  it("does nothing outside the Scripta window", () => {
    expect(changeHostPrinter("status")).toBeUndefined();
  });

  it("recognises only well-formed replies", () => {
    expect(isPrinterReply({ type: "scripta.printer.reply", requestId: "1", installed: true })).toBe(true);
    expect(isPrinterReply({ type: "scripta.printer.reply", requestId: "1" })).toBe(false);
    expect(isPrinterReply({ type: "scripta.scanners.reply", requestId: "1", installed: true })).toBe(false);
  });

  it("matches the reply to its request and passes the error on", async () => {
    const listeners = new Set<Listener>();
    const postMessage = vi.fn((message: { requestId: string }) => {
      queueMicrotask(() => {
        for (const listener of [...listeners]) {
          listener({ data: { type: "scripta.printer.reply", requestId: "other", installed: true } } as MessageEvent<unknown>);
          listener({
            data: { type: "scripta.printer.reply", requestId: message.requestId, installed: false, error: "No permission." },
          } as MessageEvent<unknown>);
        }
      });
    });
    (window as unknown as { chrome: unknown }).chrome = {
      webview: {
        postMessage,
        addEventListener: (_: string, l: Listener) => listeners.add(l),
        removeEventListener: (_: string, l: Listener) => listeners.delete(l),
      },
    };
    await expect(changeHostPrinter("add")).resolves.toEqual({ installed: false, error: "No permission." });
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "scripta.printer", action: "add" }));
    expect(listeners.size).toBe(0);
  });
});

describe("hostWindow exit", () => {
  it("is offered only inside the Scripta window", () => {
    expect(canExitApp()).toBe(false);
    expect(() => exitApp()).not.toThrow();
  });

  it("asks the Windows host to close", () => {
    const postMessage = vi.fn();
    (window as unknown as { chrome: unknown }).chrome = {
      webview: { postMessage, addEventListener: vi.fn(), removeEventListener: vi.fn() },
    };
    expect(canExitApp()).toBe(true);
    exitApp();
    expect(postMessage).toHaveBeenCalledWith({ type: "scripta.exit" });
  });
});
