import { useEffect } from "react";
import type { ZoomLevel } from "@embedpdf/plugin-zoom";
import { useZoomCapability } from "@embedpdf/plugin-zoom/react";
import { useScrollCapability } from "@embedpdf/plugin-scroll/react";
import { useActiveDocumentId, useDocumentReady } from "@app/components/viewer/useActiveDocumentId";
import { zoomMatches } from "@app/components/viewer/DocumentRestoreBridge";

/** Where a document was left: its page (1-based) and zoom, applied when its tab is chosen again. */
export interface RememberedView {
  page: number;
  zoom: ZoomLevel | null;
}

// The zoom plugin drops a request made before the viewport is measured, and a scroll before layout lands
// nowhere, so both are retried for up to two seconds and stop as soon as they hold.
const RETRY_MS = 100;
const MAX_TRIES = 20;

/**
 * Puts a document back where it was left when it reopens in the viewer (switching tabs). Zoom first, since the
 * page's position depends on it. Renders nothing; once the view holds it stops, so it never fights the reader.
 */
export function RememberedViewBridge({ view }: { view: RememberedView | null }) {
  const documentId = useActiveDocumentId();
  const ready = useDocumentReady();
  if (!view || !documentId || !ready) return null;
  return <ApplyRememberedView key={documentId} documentId={documentId} view={view} />;
}

function ApplyRememberedView({ documentId, view }: { documentId: string; view: RememberedView }) {
  const { provides: zoom } = useZoomCapability();
  const { provides: scroll } = useScrollCapability();

  useEffect(() => {
    if (!zoom || !scroll) return;
    const zoomScope = zoom.forDocument(documentId);
    const scrollScope = scroll.forDocument(documentId);
    let tries = 0;
    let zoomHeld = view.zoom === null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const step = () => {
      tries += 1;
      if (!zoomHeld && view.zoom !== null) {
        if (zoomMatches(zoomScope.getState(), view.zoom)) zoomHeld = true;
        else zoomScope.requestZoom(view.zoom);
      }
      // A zoom that never takes still lets the page be restored, halfway through the retries.
      if (zoomHeld || tries > MAX_TRIES / 2) {
        const total = scrollScope.getTotalPages();
        const target = Math.min(view.page, total);
        if (total > 0 && scrollScope.getCurrentPage() === target && zoomHeld) return;
        if (total > 0) scrollScope.scrollToPage({ pageNumber: target, behavior: "instant" });
      }
      if (tries < MAX_TRIES) timer = setTimeout(step, RETRY_MS);
    };
    timer = setTimeout(step, 0);
    return () => clearTimeout(timer);
  }, [zoom, scroll, documentId, view]);

  return null;
}
