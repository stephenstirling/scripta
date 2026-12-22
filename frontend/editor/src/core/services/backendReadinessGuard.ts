import { whenEngineReady } from "@app/services/engineReadiness";

/**
 * Waits for the engine before a tool runs, so a tool started in the first moments of the desktop app runs as soon as
 * the engine is up instead of failing. Immediate in a browser.
 * @param _endpoint - Optional endpoint path (every endpoint waits on the same engine)
 */
export async function ensureBackendReady(_endpoint?: string): Promise<boolean> {
  return whenEngineReady();
}
