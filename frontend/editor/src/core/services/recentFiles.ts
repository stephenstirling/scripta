import type { ScriptaFileStub } from "@app/types/fileContext";

/** How many files Open recent lists. */
export const RECENT_LIMIT = 10;

const STORAGE_KEY = "scripta.recentFiles";

/**
 * The files opened most recently, newest first, as the ids that start their version chains, so an entry follows
 * the file through every later version. The files themselves stay in the library; this list only points at them,
 * and clearing it removes nothing from the library.
 */
export function loadRecentFiles(): string[] {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "[]",
    );
    return Array.isArray(stored)
      ? stored.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

export function saveRecentFiles(ids: readonly string[]): void {
  try {
    if (ids.length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage refused (a private window, full or blocked): the list just isn't kept.
  }
}

/** `ids` with `opened` moved to the front, in `RECENT_LIMIT` entries at most; the same array when unchanged. */
export function rememberOpened(
  ids: readonly string[],
  opened: readonly string[],
): readonly string[] {
  if (opened.length === 0) return ids;
  const next = [...new Set([...opened, ...ids])].slice(0, RECENT_LIMIT);
  return next.length === ids.length && next.every((id, i) => id === ids[i])
    ? ids
    : next;
}

export function versionChainId(
  stub: Pick<ScriptaFileStub, "id" | "originalFileId">,
): string {
  return stub.originalFileId || stub.id;
}

/** The latest version of each listed file still in the library, in the list's order. */
export function recentEntries(
  ids: readonly string[],
  leaves: readonly ScriptaFileStub[],
): ScriptaFileStub[] {
  const byChain = new Map(
    leaves.map((stub) => [versionChainId(stub), stub] as const),
  );
  return ids.flatMap((id) => {
    const stub = byChain.get(id);
    return stub ? [stub] : [];
  });
}
