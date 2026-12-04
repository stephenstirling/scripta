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
 * `{ type: "scripta.notify", title, body }`, and `{ type: "scripta.printer", requestId, action }` answered by
 * `{ type: "scripta.printer.reply", requestId, installed, error? }`.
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
