import { useCallback } from "react";
import { useFileHandler } from "@app/hooks/useFileHandler";
import { useFileSelection } from "@app/contexts/FileContext";
import { useNavigationActions } from "@app/contexts/NavigationContext";
import { useToolWorkflowActions } from "@app/contexts/ToolWorkflowContext";
import { useViewer } from "@app/contexts/ViewerContext";
import { requestConvertPreset } from "@app/services/convertPreset";

const MODES = ["open", "combine", "convert", "compress", "ocr"] as const;
export type OpenFilesMode = (typeof MODES)[number];

export function isOpenFilesMode(mode: unknown): mode is OpenFilesMode {
  return MODES.includes(mode as OpenFilesMode);
}

/** The tool each mode opens on its files; "open" shows them in the viewer instead. */
const TOOL_FOR_MODE = {
  combine: "merge",
  convert: "convert",
  compress: "compress",
  ocr: "ocr",
} as const satisfies Record<Exclude<OpenFilesMode, "open">, string>;

/**
 * Adds files to the workspace and shows them: "open" in the viewer, the others in their tool with the files
 * selected. Combining fewer than two files has nothing to combine, so it opens the one file instead.
 */
export function useOpenFiles(): (
  files: File[],
  mode: OpenFilesMode,
) => Promise<void> {
  const { addFiles } = useFileHandler();
  const { setSelectedFiles } = useFileSelection();
  const { actions: navActions } = useNavigationActions();
  const { handleToolSelect } = useToolWorkflowActions();
  const { setActiveFileId } = useViewer();

  return useCallback(
    async (files, mode) => {
      if (files.length === 0) return;
      const added = await addFiles(files, { selectFiles: false });
      const ids = added.map((file) => file.fileId);
      setSelectedFiles(ids);
      if (mode === "open" || (mode === "combine" && ids.length < 2)) {
        setActiveFileId(ids[0]);
        navActions.setWorkbench("viewer");
        return;
      }
      handleToolSelect(TOOL_FOR_MODE[mode]);
      if (mode === "convert") requestConvertPreset({ toExtension: "pdf" });
    },
    [addFiles, setSelectedFiles, setActiveFileId, navActions, handleToolSelect],
  );
}
