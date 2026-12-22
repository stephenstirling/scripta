import { afterEach, describe, expect, it, vi } from "vitest";

type Readiness = typeof import("@app/services/engineReadiness");

async function load(inWindowsApp: boolean): Promise<Readiness> {
  vi.resetModules();
  const win = window as Window & { chrome?: unknown };
  win.chrome = inWindowsApp
    ? {
        webview: {
          postMessage: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        },
      }
    : undefined;
  return import("@app/services/engineReadiness");
}

describe("engine readiness", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    delete (window as Window & { chrome?: unknown }).chrome;
  });

  it("is ready at once in a browser, without asking the engine", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const readiness = await load(false);

    expect(readiness.isEngineReady()).toBe(true);
    await expect(readiness.whenEngineReady()).resolves.toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("in the Windows app, waits for the engine to answer and tells subscribers", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const readiness = await load(true);
    const listener = vi.fn();
    readiness.subscribeEngineReady(listener);

    expect(readiness.isEngineReady()).toBe(false);
    const ready = readiness.whenEngineReady();
    await vi.advanceTimersByTimeAsync(600);

    await expect(ready).resolves.toBe(true);
    expect(readiness.isEngineReady()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
