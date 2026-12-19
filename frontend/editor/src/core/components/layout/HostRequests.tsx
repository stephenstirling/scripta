import ScanModal from "@app/components/shared/ScanModal";
import { useOpenFilesFromHost } from "@app/hooks/useOpenFilesFromHost";

/**
 * What Windows asks of Scripta: a double-clicked PDF, Explorer's right-click
 * verbs, the jump list's Scan. Here rather than in the workbench, so a request
 * made while Settings or the documentation is showing isn't lost.
 */
export function HostRequests() {
  const hostScan = useOpenFilesFromHost();
  return (
    <ScanModal opened={hostScan.scanRequested} onClose={hostScan.closeScan} />
  );
}
