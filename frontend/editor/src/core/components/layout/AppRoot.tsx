import { Suspense, lazy } from "react";
import { useLocation } from "react-router-dom";
import HomePage from "@app/pages/HomePage";
import { LoadingFallback } from "@app/components/shared/LoadingFallback";
import { stripBasePath } from "@app/constants/app";
import { DOCS_PATH, HAS_DOCS } from "@app/routes/docsRoute";
import { StartupPrompts } from "@app/components/startup/StartupPrompts";
import ScanModal from "@app/components/shared/ScanModal";
import { useOpenFilesFromHost } from "@app/hooks/useOpenFilesFromHost";

// Their own chunks: the settings tree (admin sections, account, licence flows)
// and the docs manifest are both large, and most sessions open neither.
const SettingsPage = lazy(() => import("@app/pages/SettingsPage"));
const DocsPage = lazy(() => import("@app/components/docs/DocsPage"));

function AppContent() {
  const { pathname } = useLocation();
  const path = stripBasePath(pathname);

  if (path.startsWith("/settings")) {
    return (
      <Suspense fallback={<LoadingFallback />}>
        <SettingsPage />
      </Suspense>
    );
  }

  if (HAS_DOCS && path.startsWith(DOCS_PATH)) {
    return (
      <Suspense fallback={<LoadingFallback />}>
        <DocsPage />
      </Suspense>
    );
  }

  return <HomePage />;
}

/**
 * What Windows asks of Scripta: a double-clicked PDF, Explorer's right-click
 * verbs, the jump list's Scan. Here rather than in the workbench, so a request
 * made while Settings or the documentation is showing isn't lost.
 */
function HostRequests() {
  const hostScan = useOpenFilesFromHost();
  return (
    <ScanModal opened={hostScan.scanRequested} onClose={hostScan.closeScan} />
  );
}

/** The editor's authenticated or login-disabled routes, including catch-all entries. */
export function AppRoot() {
  return (
    <>
      <StartupPrompts />
      <HostRequests />
      <AppContent />
    </>
  );
}
