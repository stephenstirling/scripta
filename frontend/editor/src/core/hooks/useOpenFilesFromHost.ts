import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useFileHandler } from "@app/hooks/useFileHandler";
import { useFileSelection } from "@app/contexts/FileContext";
import { useNavigationActions } from "@app/contexts/NavigationContext";
import { useToolWorkflowActions } from "@app/contexts/ToolWorkflowContext";
import { useViewer } from "@app/contexts/ViewerContext";
import { alert } from "@app/components/toast";

/**
 * Files the program hosting this page asks it to open: a PDF double-clicked in Windows, or several chosen
 * with "Combine into one PDF". Hosts that aren't a WebView2 window (any browser) never send one.
 *
 * Contract with launcher/Scripta/MainForm.cs, which must stay in step with it: once listening, the page posts
 * `{ type: "scripta.ready" }`; the host then sends `{ type: "scripta.openFiles", mode, files: [{ name, url }] }`,
 * where each url serves that file's bytes to this page only.
 */
export interface HostFile {
  name: string;
  url: string;
}

export interface OpenFilesRequest {
  type: "scripta.openFiles";
  mode: "open" | "combine";
  files: HostFile[];
}

interface WebViewHost {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  removeEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
}

function webViewHost(): WebViewHost | undefined {
  return (window as Window & { chrome?: { webview?: WebViewHost } }).chrome?.webview;
}

export function isOpenFilesRequest(data: unknown): data is OpenFilesRequest {
  if (typeof data !== "object" || data === null) return false;
  const request = data as Partial<OpenFilesRequest>;
  return (
    request.type === "scripta.openFiles" &&
    (request.mode === "open" || request.mode === "combine") &&
    Array.isArray(request.files) &&
    request.files.every((file) => typeof file?.name === "string" && typeof file?.url === "string")
  );
}

async function download(file: HostFile): Promise<File> {
  const response = await fetch(file.url);
  if (!response.ok) throw new Error(`${file.name}: ${response.status}`);
  const blob = await response.blob();
  return new File([blob], file.name, { type: blob.type || "application/pdf" });
}

/** Opens one file in the viewer, or puts several in the merge tool, as the host asked. */
export function useOpenFilesFromHost() {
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
    if (request.mode === "combine" && ids.length > 1) {
      handleToolSelect("merge");
    } else {
      setActiveFileId(ids[0]);
      navActions.setWorkbench("viewer");
    }
  };

  useEffect(() => {
    const host = webViewHost();
    if (!host) return;
    const onMessage = (event: MessageEvent<unknown>) => {
      if (isOpenFilesRequest(event.data)) void openRef.current(event.data);
    };
    host.addEventListener("message", onMessage);
    // Sent after the listener is attached, so a file the host queued during startup isn't lost.
    host.postMessage({ type: "scripta.ready" });
    return () => host.removeEventListener("message", onMessage);
  }, []);
}
