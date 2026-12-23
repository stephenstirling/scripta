import ScanModal from "@app/components/shared/ScanModal";
import { useOpenFilesFromHost } from "@app/hooks/useOpenFilesFromHost";
import { useHostKeys } from "@app/services/hostKeys";
import { SaveProblemDialog } from "@app/components/shared/saving/SaveProblemDialog";
import { useHostSaveEvents } from "@app/components/shared/saving/useHostSaveEvents";

/**
 * What Windows asks of Scripta: a double-clicked PDF, Explorer's right-click
 * verbs, the jump list's Scan, a shortcut pressed while the window rather than
 * the page had focus, and how a save went. Here rather than in the workbench,
 * so a request made while Settings or the documentation is showing isn't lost.
 */
export function HostRequests() {
  const hostScan = useOpenFilesFromHost();
  useHostKeys();
  useHostSaveEvents();
  return (
    <>
      <ScanModal opened={hostScan.scanRequested} onClose={hostScan.closeScan} />
      <SaveProblemDialog />
    </>
  );
}
