import { BASE_PATH } from "@app/constants/app";
import { webViewHost } from "@app/services/webViewHost";

/**
 * Whether the engine (the Java backend) can take work yet.
 *
 * Scripta's Windows window shows the page before the engine is up and holds the page's requests to the engine until
 * it answers (launcher/Scripta/PageFiles.cs), so a status request settles exactly when the engine is ready. In a
 * browser the engine served this page, so it is ready from the start.
 */
let ready = webViewHost() === undefined;
let waiting: Promise<true> | null = null;
const listeners = new Set<() => void>();

const RETRY_MS = 500;

export function isEngineReady(): boolean {
  return ready;
}

export function subscribeEngineReady(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Settles once the engine answers; the window closes with an error if it never does. */
export function whenEngineReady(): Promise<true> {
  if (ready) return Promise.resolve(true);
  waiting ??= waitForStatus();
  return waiting;
}

async function waitForStatus(): Promise<true> {
  for (;;) {
    try {
      const res = await fetch(`${BASE_PATH || ""}/api/v1/info/status`, {
        cache: "no-store",
      });
      if (res.ok) break;
    } catch {
      // Not listening yet: the launcher lets a held request through if the engine fails to start.
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
  ready = true;
  listeners.forEach((listener) => listener());
  return true;
}

// Asked at once, so tools are usually ready before anyone reaches one.
if (!ready) void whenEngineReady();
