import { isMacLike } from "@app/utils/hotkeys";

export type FileMenuCommand =
  | "new"
  | "open"
  | "save"
  | "saveAs"
  | "print"
  | "close";

const KEYS: Record<FileMenuCommand, { key: string; shift?: boolean }> = {
  new: { key: "N" },
  open: { key: "O" },
  save: { key: "S" },
  saveAs: { key: "S", shift: true },
  print: { key: "P" },
  close: { key: "W" },
};

/**
 * The file menu's keys that this hook answers: Ctrl+N, Ctrl+S, Ctrl+Shift+S and Ctrl+P (⌘ on a Mac). Ctrl+O and
 * Ctrl+W already have their own listeners (useOpenFileShortcut, the document tabs).
 */
export function fileMenuShortcut(
  event: KeyboardEvent,
): Exclude<FileMenuCommand, "open" | "close"> | null {
  if (event.altKey || event.repeat || !(event.ctrlKey || event.metaKey))
    return null;
  const pressed = (key: string) =>
    event.key.toUpperCase() === key || event.code === `Key${key}`;
  if (pressed("S")) return event.shiftKey ? "saveAs" : "save";
  if (event.shiftKey) return null;
  if (pressed("N")) return "new";
  if (pressed("P")) return "print";
  return null;
}

/** The command's keys as the menu shows them on this platform. */
export function fileMenuShortcutLabel(command: FileMenuCommand): string {
  const { key, shift } = KEYS[command];
  if (isMacLike()) return `${shift ? "⇧" : ""}⌘${key}`;
  return `Ctrl+${shift ? "Shift+" : ""}${key}`;
}
