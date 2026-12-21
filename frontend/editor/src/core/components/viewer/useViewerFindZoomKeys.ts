import { useEffect, useRef } from "react";
import { isMacLike } from "@app/utils/hotkeys";

export type ViewerFindZoomCommand = "find" | "zoomIn" | "zoomOut" | "zoomFit";

/** Ctrl (⌘ on a Mac) +F, +plus, +minus or +0, on either keyboard row or the number pad. */
export function viewerFindZoomCommand(
  event: KeyboardEvent,
): ViewerFindZoomCommand | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  if (event.code === "KeyF" || event.key === "f" || event.key === "F")
    return event.shiftKey ? null : "find";
  if (["=", "+"].includes(event.key) || event.code === "NumpadAdd")
    return "zoomIn";
  if (["-", "_"].includes(event.key) || event.code === "NumpadSubtract")
    return "zoomOut";
  if (event.key === "0" || event.code === "Numpad0") return "zoomFit";
  return null;
}

/** Find's keys as tooltips show them on this platform. */
export function findShortcutLabel(): string {
  return isMacLike() ? "⌘F" : "Ctrl+F";
}

/**
 * Find and zoom for the open PDF, whatever has focus and wherever the pointer
 * is: caught before a field or the rest of the page can take the key. A dialog
 * over the viewer keeps its keys.
 */
export function useViewerFindZoomKeys(
  enabled: boolean,
  run: (command: ViewerFindZoomCommand) => void,
) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const command = viewerFindZoomCommand(event);
      if (!command) return;
      if ((event.target as Element | null)?.closest?.('[role="dialog"]'))
        return;
      event.preventDefault();
      event.stopPropagation();
      latest.current(command);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled]);
}
