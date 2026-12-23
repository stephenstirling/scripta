import { assertFilesNotBlocked } from "@app/services/policyFileGuard";
import type { ScriptaFileStub } from "@app/types/fileContext";
import { canSaveThroughHost, fileNameOf, saveThroughHost, type HostSaveReply } from "@app/services/hostSave";
import { askToSaveAs } from "@app/components/shared/saving/saveProblemPrompt";
import { showSavedToast } from "@app/components/shared/saving/savedToast";

export interface DownloadRequest {
  data: Blob | File;
  filename: string;
  /**
   * The file this document was opened from. Given, the save writes over it (Save); left out, Windows' Save as
   * dialog asks where (Save as, a tool's result, a copy). Only a Save command passes it.
   */
  localPath?: string;
  /** The original's last-write time when opened or last saved, so a file changed since isn't overwritten. */
  localModified?: number;
  /** Workspace fileId of the file being exported, when known. Lets export-time
   *  policy enforcement version the in-editor file (not just the download). */
  fileId?: string;
}

export interface DownloadResult {
  savedPath?: string;
  /** The saved file's last-write time, for the next save's change check. */
  savedModified?: number;
  cancelled?: boolean;
}

export async function downloadFile(request: DownloadRequest): Promise<DownloadResult> {
  assertFilesNotBlocked([request.fileId]);
  if (canSaveThroughHost()) return saveWithHost(request);

  const url = URL.createObjectURL(request.data);

  const link = document.createElement("a");
  link.href = url;
  link.download = request.filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);

  return { savedPath: request.localPath };
}

export async function downloadFromUrl(url: string, filename: string, localPath?: string): Promise<DownloadResult> {
  assertFilesNotBlocked();
  if (canSaveThroughHost()) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${filename}: ${response.status}`);
    return saveWithHost({ data: await response.blob(), filename, localPath });
  }
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return { savedPath: localPath };
}

/** Saves in place, or through Save as; a refused save is explained and Save as offered until it saves or is let go. */
async function saveWithHost(request: DownloadRequest): Promise<DownloadResult> {
  let reply: HostSaveReply = await saveThroughHost(request.data, {
    mode: request.localPath ? "save" : "saveAs",
    name: request.filename,
    path: request.localPath,
    modified: request.localModified,
  });
  while (reply.status === "refused") {
    if (!(await askToSaveAs(reply.reason, request.filename))) return { cancelled: true };
    reply = await saveThroughHost(request.data, {
      mode: "saveAs",
      name: request.filename,
      path: request.localPath,
    });
  }
  if (reply.status === "cancelled") return { cancelled: true };
  showSavedToast(reply.path);
  return { savedPath: reply.path, savedModified: reply.modified };
}

/**
 * How a document's record changes after it was saved: it now is the saved file (as after Save as in any Windows
 * program), so the next Save writes there. Null when nothing was saved, or in a browser, where nothing links a
 * document to a file.
 */
export function linkToSaved(
  result: DownloadResult,
): Pick<ScriptaFileStub, "localFilePath" | "diskSyncedModifiedMs" | "isDirty" | "name"> | null {
  if (result.cancelled || !result.savedPath || result.savedModified === undefined) return null;
  return {
    localFilePath: result.savedPath,
    diskSyncedModifiedMs: result.savedModified,
    isDirty: false,
    name: fileNameOf(result.savedPath),
  };
}
