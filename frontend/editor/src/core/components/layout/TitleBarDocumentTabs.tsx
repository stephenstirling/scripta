import { useEffect, useRef, useState, type DragEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Icon } from "@app/ui/Icon";
import { useAllFiles, useFileActions } from "@app/contexts/FileContext";
import { useViewer } from "@app/contexts/ViewerContext";
import { useNavigationActions, useNavigationState } from "@app/contexts/NavigationContext";
import { useTitleBarStrip } from "@app/contexts/TitleBarStripContext";
import { truncateCenter } from "@app/utils/textUtils";
import { moveTab, stepTab, tabShortcut } from "@app/components/layout/documentTabs";
import { canSaveThroughHost } from "@app/services/hostSave";
import type { FileId } from "@app/types/file";

// A drag type of its own: the workbench takes drags carrying "Files", so a tab drag passes it by.
const TAB_DRAG_TYPE = "application/x-scripta-document-tab";

/**
 * One tab per open document, portalled into the title-bar strip. It lives here
 * rather than in the strip because the file and viewer state exist only inside
 * the app providers; the strip sits above them. Renders nothing while the strip
 * is off, and never calls those providers' hooks then, so a tree without them
 * (a unit test, a phone) can still render AppLayout.
 */
export function TitleBarDocumentTabs() {
  const strip = useTitleBarStrip();
  if (!strip.enabled || !strip.tabsSlot) return null;
  return <DocumentTabs slot={strip.tabsSlot} />;
}

function DocumentTabs({ slot }: { slot: HTMLElement }) {
  const { t } = useTranslation();
  const { fileStubs } = useAllFiles();
  const { actions: fileActions } = useFileActions();
  const { activeFileId, setActiveFileId } = useViewer();
  const { actions } = useNavigationActions();
  const { hasUnsavedChanges: viewerHasEdits } = useNavigationState();
  const tablist = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<FileId | null>(null);
  const [dropAt, setDropAt] = useState<{ id: FileId; place: "before" | "after" } | null>(null);

  const ids = fileStubs.map((stub) => stub.id);
  const currentId = (activeFileId as FileId | null) ?? ids[0] ?? null;

  const show = (id: FileId) => {
    setActiveFileId(id);
    actions.setWorkbench("viewer");
  };

  const close = async (id: FileId) => {
    if (id === currentId) {
      const next = fileStubs.find((stub) => stub.id !== id);
      if (next) setActiveFileId(next.id);
    }
    await fileActions.removeFiles([id], false);
  };

  // The listener is attached once; it reads the latest tabs through this ref.
  const latest = useRef({ ids, currentId, show, close });
  latest.current = { ids, currentId, show, close };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const shortcut = tabShortcut(event);
      if (!shortcut) return;
      const { ids: open, currentId: current } = latest.current;
      if (open.length === 0) return;
      event.preventDefault();
      if (shortcut === "close") {
        if (current) void latest.current.close(current);
        return;
      }
      const next = stepTab(open, current, shortcut === "next" ? 1 : -1);
      if (next) latest.current.show(next);
    };
    // Captured, so a field that stops key events (a form field) can't swallow them.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  // The active tab is always in view: when it changes, when tabs come or go, and when the window narrows.
  useEffect(() => {
    const list = tablist.current;
    if (!list) return;
    const reveal = () => {
      const active = list.querySelector<HTMLElement>(".title-bar-tab[data-active]");
      if (!active) return;
      const left = active.offsetLeft - list.offsetLeft;
      const right = left + active.offsetWidth;
      if (left < list.scrollLeft) list.scrollLeft = left;
      else if (right > list.scrollLeft + list.clientWidth) list.scrollLeft = right - list.clientWidth;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    return () => observer.disconnect();
  }, [currentId, ids.length]);

  if (fileStubs.length === 0) return null;

  // Unsaved: changed since the last save, edits in the viewer not yet written into the file, or, in the Windows app,
  // a document that was never saved to disk (a new PDF, a tool's result).
  const desktop = canSaveThroughHost();
  const unsaved = (stub: (typeof fileStubs)[number], selected: boolean) =>
    stub.isDirty === true || (selected && viewerHasEdits) || (desktop && !stub.localFilePath);

  const placeFor = (event: DragEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientX < box.left + box.width / 2 ? "before" : "after";
  };

  const endDrag = () => {
    setDragging(null);
    setDropAt(null);
  };

  const drop = (target: FileId, event: DragEvent<HTMLElement>) => {
    const moved = event.dataTransfer.getData(TAB_DRAG_TYPE) as FileId;
    endDrag();
    if (!moved) return;
    event.preventDefault();
    const order = moveTab(ids, moved, target, placeFor(event));
    if (order !== ids) fileActions.reorderFiles([...order]);
  };

  return createPortal(
    <div
      ref={tablist}
      className="title-bar-tabs"
      role="tablist"
      aria-label={t("titleBar.documents", "Open documents")}
      // The row has no scroll bar; a mouse wheel scrolls it sideways.
      onWheel={(event) => {
        if (event.deltaY === 0 || event.currentTarget.scrollWidth <= event.currentTarget.clientWidth) return;
        event.currentTarget.scrollLeft += event.deltaY;
      }}
    >
      {fileStubs.map((stub) => {
        const selected = stub.id === currentId;
        const changed = unsaved(stub, selected);
        return (
          <div
            key={stub.id}
            className="title-bar-tab"
            data-active={selected || undefined}
            data-unsaved={changed || undefined}
            data-dragging={dragging === stub.id || undefined}
            data-drop={dropAt?.id === stub.id ? dropAt.place : undefined}
            draggable={fileStubs.length > 1}
            onDragStart={(event) => {
              event.dataTransfer.setData(TAB_DRAG_TYPE, stub.id);
              event.dataTransfer.effectAllowed = "move";
              setDragging(stub.id);
            }}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes(TAB_DRAG_TYPE)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              const place = placeFor(event);
              if (dropAt?.id !== stub.id || dropAt.place !== place) setDropAt({ id: stub.id, place });
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropAt(null);
            }}
            onDrop={(event) => drop(stub.id, event)}
            onDragEnd={endDrag}
            // A middle click closes a tab, as in a browser; mousedown is stopped so it doesn't start autoscroll.
            onMouseDown={(event) => {
              if (event.button === 1) event.preventDefault();
            }}
            onAuxClick={(event) => {
              if (event.button !== 1) return;
              event.preventDefault();
              void close(stub.id);
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={selected}
              className="title-bar-tab__label"
              title={stub.name}
              aria-description={changed ? t("titleBar.unsaved", "Unsaved changes") : undefined}
              onClick={() => show(stub.id)}
            >
              <Icon name="file" size="0.875rem" />
              <>
                <span>{truncateCenter(stub.name, 28)}</span>
              </>
              {stub.toolHistory?.some((op) => op.toolId === "ocr") && (
                <span
                  className="title-bar-tab__status"
                  role="img"
                  aria-label={t("titleBar.textRecognised", "Text recognised")}
                  title={t("titleBar.textRecognised", "Text recognised")}
                />
              )}
            </button>
            <button
              type="button"
              className="title-bar-tab__close"
              aria-label={t("titleBar.closeDocument", "Close {{name}}", {
                name: stub.name,
              })}
              onClick={() => void close(stub.id)}
            >
              {/* An unsaved tab shows a dot here; hovering the tab, or focusing the button, shows the close cross. */}
              {changed && <span className="title-bar-tab__unsaved" aria-hidden="true" />}
              <Icon name="x" size="0.75rem" className="title-bar-tab__cross" />
            </button>
          </div>
        );
      })}
    </div>,
    slot,
  );
}
