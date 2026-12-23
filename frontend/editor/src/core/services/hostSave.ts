import { webViewHost } from "@app/services/webViewHost";

/**
 * Saving through Scripta's Windows window: the launcher writes the file (in place, or where Windows' Save as dialog
 * says) and nothing goes through the browser's downloads. Contract with launcher/Scripta/HostSave.cs, which must
 * stay in step.
 */

/** Why the launcher didn't save: SaveProblem in SafeSave.cs. */
export type SaveRefusal = "readOnly" | "inUse" | "changed" | "missing" | "noAccess" | "failed";

export type HostSaveReply =
  | { status: "saved"; path: string; modified: number }
  | { status: "cancelled" }
  | { status: "refused"; reason: SaveRefusal; path?: string };

export interface HostSaveRequest {
  /** "save" writes over `path`; without a path, or for "saveAs", Windows' Save as dialog picks where. */
  mode: "save" | "saveAs";
  name: string;
  path?: string;
  /** The file's last-write time when it was opened or last saved; a file changed since is refused. */
  modified?: number;
}

const SAVE_ENDPOINT = "https://scripta.save/";

export function canSaveThroughHost(): boolean {
  return webViewHost() !== undefined;
}

export async function saveThroughHost(data: Blob, request: HostSaveRequest): Promise<HostSaveReply> {
  const url = `${SAVE_ENDPOINT}?m=${encodeURIComponent(JSON.stringify(request))}`;
  try {
    const response = await fetch(url, {
      method: "POST",
      body: await data.arrayBuffer(),
    });
    if (response.ok) return (await response.json()) as HostSaveReply;
  } catch (error) {
    console.error("[hostSave] The launcher didn't answer", error);
  }
  return { status: "refused", reason: "failed", path: request.path };
}

/** The folder part of a Windows path. */
export function folderOf(path: string): string {
  const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return cut > 0 ? path.slice(0, cut) : path;
}

export function fileNameOf(path: string): string {
  return path.slice(folderOf(path).length + 1) || path;
}

/** Opens a file Scripta saved in the program Windows uses for it. */
export function openSaved(path: string): void {
  webViewHost()?.postMessage({ type: "scripta.openSaved", path });
}

/** Opens File Explorer at a file Scripta saved, with it selected. */
export function showSaved(path: string): void {
  webViewHost()?.postMessage({ type: "scripta.showSaved", path });
}
