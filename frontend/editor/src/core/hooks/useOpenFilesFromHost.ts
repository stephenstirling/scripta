import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFileHandler } from "@app/hooks/useFileHandler";
import { useFileSelection } from "@app/contexts/FileContext";
import { useNavigationActions } from "@app/contexts/NavigationContext";
import { useToolWorkflowActions } from "@app/contexts/ToolWorkflowContext";
import { useViewer } from "@app/contexts/ViewerContext";
import { alert } from "@app/components/toast";
import { webViewHost } from "@app/services/webViewHost";
import { requestConvertPreset } from "@app/services/convertPreset";

/**
 * What the program hosting this page asks of it: a PDF double-clicked in Windows, a right-click action on files in
 * Explorer, or "Scan a document" from the taskbar's jump list. Hosts that aren't a WebView2 window (any browser)
 * never send one.
 *
 * Contract with launcher/Scripta/HostFiles.cs, which must stay in step with it: once listening, the page posts
 * `{ type: "scripta.ready" }`; the host then sends `{ type: "scripta.openFiles", mode, files: [{ name, url }] }`,
 * where each url serves that file's bytes to this page only, or `{ type: "scripta.hostAction", action: "scan" }`.
 */
export interface HostFile {
  name: string;
  url: string;
}

const MODES = ["open", "combine", "convert", "compress", "ocr"] as const;
export type OpenFilesMode = (typeof MODES)[number];

export interface OpenFilesRequest {
  type: "scripta.openFiles";
  mode: OpenFilesMode;
  files: HostFile[];
}

/** The tool each right-click action opens on its files; "open" shows them in the viewer instead. */
const TOOL_FOR_MODE = {
  combine: "merge",
  convert: "convert",
  compress: "compress",
  ocr: "ocr",
} as const satisfies Record<Exclude<OpenFilesMode, "open">, string>;

export function isScanRequest(data: unknown): boolean {
  if (typeof data !== "object" || data === null) return false;
  const request = data as { type?: unknown; action?: unknown };
  return request.type === "scripta.hostAction" && request.action === "scan";
}

export function isOpenFilesRequest(data: unknown): data is OpenFilesRequest {
  if (typeof data !== "object" || data === null) return false;
  const request = data as Partial<OpenFilesRequest>;
  return (
    request.type === "scripta.openFiles" &&
    MODES.includes(request.mode as OpenFilesMode) &&
    Array.isArray(request.files) &&
    request.files.every((file) => typeof file?.name === "string" && typeof file?.url === "string")
  );
}

async function download(file: HostFile): Promise<File> {
  const response = await fetch(file.url);
  if (!response.ok) throw new Error(`${file.name}: ${response.status}`);
  const blob = await response.blob();
  // The host labels only PDFs and pictures; anything else is recognised by its name.
  const type = blob.type === "application/octet-stream" ? "" : blob.type;
  return new File([blob], file.name, { type });
}

/**
 * Opens files in the viewer or the tool the host asked for. Returns whether the host asked for the Scan window,
 * which the caller shows.
 */
export function useOpenFilesFromHost(): { scanRequested: boolean; closeScan: () => void } {
  const [scanRequested, setScanRequested] = useState(false);
  const { t } = useTranslation();
  const { addFiles } = useFileHandler();
  const { setSelectedFiles } = useFileSelection();
  const { actions: navActions } = useNavigationActions();
  const { handleToolSelect } = useToolWorkflowActions();
  const { setActiveFileId } = useViewer();

  const openRef = useRef<(request: OpenFilesRequest) => Promise<void>>(async () => {});
  openRef.current = async (request) => {
    const results = await Promise.allSettled(request.files.map(download));
    const files = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const failed = results.length - files.length;
    if (failed > 0) {
      alert({
        alertType: "error",
        title:
          failed === 1
            ? t("hostFiles.openFailedSingle", "A file couldn't be opened")
            : t("hostFiles.openFailedSome", "{{failed}} files couldn't be opened", { failed }),
        expandable: false,
        durationMs: 5000,
      });
    }
    if (files.length === 0) return;

    const added = await addFiles(files, { selectFiles: false });
    const ids = added.map((file) => file.fileId);
    setSelectedFiles(ids);
    if (request.mode === "open" || (request.mode === "combine" && ids.length < 2)) {
      setActiveFileId(ids[0]);
      navActions.setWorkbench("viewer");
      return;
    }
    handleToolSelect(TOOL_FOR_MODE[request.mode]);
    if (request.mode === "convert") requestConvertPreset({ toExtension: "pdf" });
  };

  useEffect(() => {
    const host = webViewHost();
    if (!host) return;
    const onMessage = (event: MessageEvent<unknown>) => {
      if (isOpenFilesRequest(event.data)) void openRef.current(event.data);
      else if (isScanRequest(event.data)) setScanRequested(true);
    };
    host.addEventListener("message", onMessage);
    // Sent after the listener is attached, so a file the host queued during startup isn't lost.
    host.postMessage({ type: "scripta.ready" });
    return () => host.removeEventListener("message", onMessage);
  }, []);

  return { scanRequested, closeScan: () => setScanRequested(false) };
}
