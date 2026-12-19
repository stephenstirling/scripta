import { useCallback, useEffect, useRef, useState } from "react";
import { useAllFiles } from "@app/contexts/FileContext";
import { useIndexedDB } from "@app/contexts/IndexedDBContext";
import { useFilesModalContext } from "@app/contexts/FilesModalContext";
import { useNavigationActions } from "@app/contexts/NavigationContext";
import { useViewer } from "@app/contexts/ViewerContext";
import type { ScriptaFileStub } from "@app/types/fileContext";
import {
  loadRecentFiles,
  recentEntries,
  rememberOpened,
  saveRecentFiles,
  versionChainId,
} from "@app/services/recentFiles";

/**
 * Open recent: every file that joins the workspace is remembered, however it was opened. Reopening one shows it
 * if it is still open, and otherwise brings its latest version back from the library as the library itself does.
 */
export function useRecentFiles() {
  const { fileStubs } = useAllFiles();
  const { loadLeafMetadata } = useIndexedDB();
  const { onRecentFileSelect } = useFilesModalContext();
  const { setActiveFileId } = useViewer();
  const { actions: navActions } = useNavigationActions();
  const [ids, setIds] = useState<readonly string[]>(loadRecentFiles);
  const openChains = useRef(new Set<string>());

  useEffect(() => {
    const chains = fileStubs.map(versionChainId);
    const opened = chains.filter((id) => !openChains.current.has(id));
    openChains.current = new Set(chains);
    setIds((prev) => {
      const next = rememberOpened(prev, opened);
      if (next !== prev) saveRecentFiles(next);
      return next;
    });
  }, [fileStubs]);

  const load = useCallback(
    async (): Promise<ScriptaFileStub[]> =>
      recentEntries(ids, await loadLeafMetadata()),
    [ids, loadLeafMetadata],
  );

  const open = useCallback(
    async (stub: ScriptaFileStub) => {
      const chain = versionChainId(stub);
      const alreadyOpen = fileStubs.find(
        (open) => versionChainId(open) === chain,
      );
      if (alreadyOpen) {
        setActiveFileId(alreadyOpen.id);
        navActions.setWorkbench("viewer");
        return;
      }
      await onRecentFileSelect([stub]);
    },
    [fileStubs, setActiveFileId, navActions, onRecentFileSelect],
  );

  const clear = useCallback(() => {
    setIds([]);
    saveRecentFiles([]);
  }, []);

  return { hasRecent: ids.length > 0, load, open, clear };
}
