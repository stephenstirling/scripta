import type { FileId } from "@app/types/file";

export type TabShortcut = "next" | "previous" | "close";

/**
 * The tab keys of a desktop PDF editor: Ctrl+Tab / Ctrl+PageDown for the next document, Ctrl+Shift+Tab /
 * Ctrl+PageUp for the previous one, Ctrl+W / Ctrl+F4 (⌘W on a Mac) to close it. A browser keeps most of these
 * for its own tabs; the Windows app, which has no browser tabs, receives them all.
 */
export function tabShortcut(event: KeyboardEvent): TabShortcut | null {
  if (event.altKey) return null;
  const key = event.key;
  if (event.ctrlKey && !event.metaKey) {
    if (key === "Tab") return event.shiftKey ? "previous" : "next";
    if (key === "PageDown" && !event.shiftKey) return "next";
    if (key === "PageUp" && !event.shiftKey) return "previous";
    if (key === "F4" && !event.shiftKey) return "close";
  }
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && (key === "w" || key === "W" || event.code === "KeyW"))
    return "close";
  return null;
}

/** The id one step from `current`, wrapping round; null when there is nowhere to go. */
export function stepTab(ids: readonly FileId[], current: FileId | null, step: 1 | -1): FileId | null {
  if (ids.length < 2) return null;
  const at = current === null ? -1 : ids.indexOf(current);
  if (at < 0) return ids[0];
  return ids[(at + step + ids.length) % ids.length];
}

/** `ids` with `moved` dropped before or after `target`; the same array when nothing moves. */
export function moveTab(ids: readonly FileId[], moved: FileId, target: FileId, place: "before" | "after"): readonly FileId[] {
  if (moved === target || !ids.includes(moved) || !ids.includes(target)) return ids;
  const without = ids.filter((id) => id !== moved);
  const at = without.indexOf(target) + (place === "after" ? 1 : 0);
  const next = [...without.slice(0, at), moved, ...without.slice(at)];
  return next.every((id, i) => id === ids[i]) ? ids : next;
}
