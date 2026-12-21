import { webViewHost } from "@app/services/webViewHost";

export interface PrinterState {
  installed: boolean;
  /** Why the last change didn't happen, written for the person. */
  error?: string;
}

interface PrinterReply extends PrinterState {
  type: "scripta.printer.reply";
  requestId: string;
}

let lastPrinterRequest = 0;

/**
 * Things only Scripta's own Windows window can do for the page; in a browser each is a no-op.
 *
 * Contract with launcher/Scripta/MainForm.cs, which must stay in step: `{ type: "scripta.theme", dark }`,
 * `{ type: "scripta.notify", title, body }`, `{ type: "scripta.printer", requestId, action }` answered by
 * `{ type: "scripta.printer.reply", requestId, installed, error? }`, `{ type: "scripta.updates", requestId }` answered by
 * `{ type: "scripta.updates.reply", requestId, integra, canOpenIntegra }`, `{ type: "scripta.openIntegra" }`, and
 * `{ type: "scripta.exit" }`, which closes the window.
 */
export function tellHostTheme(dark: boolean): void {
  webViewHost()?.postMessage({ type: "scripta.theme", dark });
}

/** A Windows notification; the window shows it only while the person is using something else. */
export function notifyHost(title: string, body: string): void {
  webViewHost()?.postMessage({ type: "scripta.notify", title, body });
}

export function isPrinterReply(data: unknown): data is PrinterReply {
  if (typeof data !== "object" || data === null) return false;
  const reply = data as Partial<PrinterReply>;
  return reply.type === "scripta.printer.reply" && typeof reply.requestId === "string" && typeof reply.installed === "boolean";
}

/**
 * Asks about, adds or removes the "Scripta" printer. Adding and removing wait for Windows' administrator prompt,
 * so they can take as long as the person does. Undefined outside the Scripta window.
 */
export function changeHostPrinter(action: "status" | "add" | "remove"): Promise<PrinterState> | undefined {
  const host = webViewHost();
  if (!host) return undefined;
  const requestId = `printer-${Date.now()}-${++lastPrinterRequest}`;
  return new Promise((resolve) => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (!isPrinterReply(event.data) || event.data.requestId !== requestId) return;
      host.removeEventListener("message", onMessage);
      resolve({
        installed: event.data.installed,
        error: event.data.error ?? undefined,
      });
    };
    host.addEventListener("message", onMessage);
    host.postMessage({ type: "scripta.printer", requestId, action });
  });
}

/** Who keeps this copy of Scripta up to date. */
export interface HostUpdateSource {
  /** Integra installed Scripta and updates it, so Scripta doesn't check for updates itself. */
  integra: boolean;
  /** Integra is on this PC, so it can be opened from Scripta. */
  canOpenIntegra: boolean;
}

interface UpdatesReply extends HostUpdateSource {
  type: "scripta.updates.reply";
  requestId: string;
}

let lastUpdatesRequest = 0;

export function isUpdatesReply(data: unknown): data is UpdatesReply {
  if (typeof data !== "object" || data === null) return false;
  const reply = data as Partial<UpdatesReply>;
  return (
    reply.type === "scripta.updates.reply" &&
    typeof reply.requestId === "string" &&
    typeof reply.integra === "boolean" &&
    typeof reply.canOpenIntegra === "boolean"
  );
}

/**
 * Asks the Scripta window who updates Scripta. Undefined outside the Scripta window. A window too old to answer
 * resolves to "Scripta updates itself" after `timeoutMs`, so the page's own update check still runs there.
 */
export function askHostUpdateSource(timeoutMs = 2000): Promise<HostUpdateSource> | undefined {
  const host = webViewHost();
  if (!host) return undefined;
  const requestId = `updates-${Date.now()}-${++lastUpdatesRequest}`;
  return new Promise((resolve) => {
    const finish = (source: HostUpdateSource) => {
      clearTimeout(timer);
      host.removeEventListener("message", onMessage);
      resolve(source);
    };
    const onMessage = (event: MessageEvent<unknown>) => {
      if (!isUpdatesReply(event.data) || event.data.requestId !== requestId) return;
      finish({ integra: event.data.integra, canOpenIntegra: event.data.canOpenIntegra });
    };
    const timer = setTimeout(() => finish({ integra: false, canOpenIntegra: false }), timeoutMs);
    host.addEventListener("message", onMessage);
    host.postMessage({ type: "scripta.updates", requestId });
  });
}

/** Starts Integra, which shows and installs Scripta's updates. */
export function openIntegra(): void {
  webViewHost()?.postMessage({ type: "scripta.openIntegra" });
}

/** Whether the page is in Scripta's own window, which can close itself; a browser tab can't. */
export function canExitApp(): boolean {
  return webViewHost() !== undefined;
}

/** Closes Scripta's window and stops the engine. The caller asks about unsaved work first. */
export function exitApp(): void {
  webViewHost()?.postMessage({ type: "scripta.exit" });
}
