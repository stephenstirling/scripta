import { webViewHost } from "@app/services/webViewHost";

/**
 * Things only Scripta's own Windows window can do for the page; in a browser each is a no-op.
 *
 * Contract with launcher/Scripta/MainForm.cs, which must stay in step: `{ type: "scripta.theme", dark }` and
 * `{ type: "scripta.notify", title, body }`.
 */
export function tellHostTheme(dark: boolean): void {
  webViewHost()?.postMessage({ type: "scripta.theme", dark });
}

/** A Windows notification; the window shows it only while the person is using something else. */
export function notifyHost(title: string, body: string): void {
  webViewHost()?.postMessage({ type: "scripta.notify", title, body });
}
