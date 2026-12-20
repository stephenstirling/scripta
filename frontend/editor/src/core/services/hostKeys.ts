import { useEffect } from "react";
import { webViewHost } from "@app/services/webViewHost";

/** A Ctrl shortcut Windows delivered to Scripta's window rather than the page (see MainForm.ProcessCmdKey). */
export interface HostKey {
  type: "scripta.key";
  key: string;
  code: string;
  shift: boolean;
}

export function isHostKey(data: unknown): data is HostKey {
  const message = data as Partial<HostKey> | null;
  return (
    message?.type === "scripta.key" &&
    typeof message.key === "string" &&
    typeof message.code === "string" &&
    typeof message.shift === "boolean"
  );
}

/** Presses the key in the page, where it would have gone, so the page's own shortcut listeners answer it. */
export function replayHostKey({ key, code, shift }: HostKey): void {
  const target = document.activeElement ?? document.body;
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      code,
      ctrlKey: true,
      shiftKey: shift,
      bubbles: true,
      cancelable: true,
    }),
  );
}

export function useHostKeys(): void {
  useEffect(() => {
    const host = webViewHost();
    if (!host) return;
    const onMessage = (event: MessageEvent<unknown>) => {
      if (isHostKey(event.data)) replayHostKey(event.data);
    };
    host.addEventListener("message", onMessage);
    return () => host.removeEventListener("message", onMessage);
  }, []);
}
