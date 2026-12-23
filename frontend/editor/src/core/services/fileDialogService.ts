import { webViewHost } from "@app/services/webViewHost";
import { readHostFile, type HostFile } from "@app/services/hostFileOrigins";
import { createQuickKey } from "@app/types/fileContext";

export interface FileWithPath {
  file: File;
  path: string;
  quickKey: string;
}

export interface FileDialogOptions {
  multiple?: boolean;
  /** Ignored in Scripta's window, whose Open dialog lists PDFs and the files Scripta converts. */
  filters?: Array<{
    name: string;
    extensions: string[];
  }>;
}

/** Whether cancelling the picker should finish instead of opening a browser fallback. */
export const hasNativeFileDialog = webViewHost() !== undefined;

/**
 * Windows' Open dialog, shown by the launcher (HostSave.cs), so each file keeps its path and Save writes back to
 * it. Empty in a browser, where the caller falls back to a file input.
 */
export async function openFileDialog(options?: FileDialogOptions): Promise<FileWithPath[]> {
  const host = webViewHost();
  if (!host) return [];
  const requestId = crypto.randomUUID();
  const offered = await new Promise<HostFile[]>((resolve) => {
    const listener = (event: MessageEvent<unknown>) => {
      const reply = event.data as {
        type?: unknown;
        requestId?: unknown;
        files?: unknown;
      } | null;
      if (reply?.type !== "scripta.openDialog.reply" || reply.requestId !== requestId) return;
      host.removeEventListener("message", listener);
      resolve(Array.isArray(reply.files) ? (reply.files as HostFile[]) : []);
    };
    host.addEventListener("message", listener);
    host.postMessage({
      type: "scripta.openDialog",
      requestId,
      multiple: options?.multiple ?? true,
    });
  });
  const files = await Promise.all(offered.map(readHostFile));
  return files.map((file, index) => ({
    file,
    path: offered[index].path ?? "",
    quickKey: createQuickKey(file),
  }));
}
