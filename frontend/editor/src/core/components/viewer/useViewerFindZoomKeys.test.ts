import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  useViewerFindZoomKeys,
  viewerFindZoomCommand,
} from "@app/components/viewer/useViewerFindZoomKeys";

const later = vi.fn();
document.addEventListener("keydown", later);
afterEach(() => {
  later.mockClear();
  document.body.innerHTML = "";
});

const keydown = (init: KeyboardEventInit) =>
  new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });

const press = (
  init: KeyboardEventInit,
  target: EventTarget = document.body,
) => {
  const event = keydown(init);
  target.dispatchEvent(event);
  return event;
};

describe("viewerFindZoomCommand", () => {
  it("reads find and the zoom keys from either row and the number pad", () => {
    expect(
      viewerFindZoomCommand(keydown({ key: "f", code: "KeyF", ctrlKey: true })),
    ).toBe("find");
    expect(
      viewerFindZoomCommand(
        keydown({ key: "=", code: "Equal", ctrlKey: true }),
      ),
    ).toBe("zoomIn");
    expect(
      viewerFindZoomCommand(
        keydown({ key: "+", code: "Equal", ctrlKey: true, shiftKey: true }),
      ),
    ).toBe("zoomIn");
    expect(
      viewerFindZoomCommand(
        keydown({ key: "+", code: "NumpadAdd", ctrlKey: true }),
      ),
    ).toBe("zoomIn");
    expect(
      viewerFindZoomCommand(
        keydown({ key: "-", code: "Minus", metaKey: true }),
      ),
    ).toBe("zoomOut");
    expect(
      viewerFindZoomCommand(
        keydown({ key: "-", code: "NumpadSubtract", ctrlKey: true }),
      ),
    ).toBe("zoomOut");
    expect(
      viewerFindZoomCommand(
        keydown({ key: "0", code: "Digit0", ctrlKey: true }),
      ),
    ).toBe("zoomFit");
  });

  it("ignores the keys without Ctrl, with Alt, and Ctrl+Shift+F", () => {
    expect(
      viewerFindZoomCommand(keydown({ key: "f", code: "KeyF" })),
    ).toBeNull();
    expect(
      viewerFindZoomCommand(
        keydown({ key: "=", code: "Equal", ctrlKey: true, altKey: true }),
      ),
    ).toBeNull();
    expect(
      viewerFindZoomCommand(
        keydown({ key: "F", code: "KeyF", ctrlKey: true, shiftKey: true }),
      ),
    ).toBeNull();
    expect(
      viewerFindZoomCommand(keydown({ key: "s", code: "KeyS", ctrlKey: true })),
    ).toBeNull();
  });
});

describe("useViewerFindZoomKeys", () => {
  it("runs the command from a field that stops key events", () => {
    const run = vi.fn();
    renderHook(() => useViewerFindZoomKeys(true, run));
    const field = document.createElement("input");
    field.addEventListener("keydown", (e) => e.stopPropagation());
    document.body.append(field);

    const event = press({ key: "-", code: "Minus", ctrlKey: true }, field);

    expect(run).toHaveBeenCalledWith("zoomOut");
    expect(event.defaultPrevented).toBe(true);
    expect(later).not.toHaveBeenCalled();
  });

  it("leaves the keys to a dialog over the viewer", () => {
    const run = vi.fn();
    renderHook(() => useViewerFindZoomKeys(true, run));
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const field = document.createElement("input");
    dialog.append(field);
    document.body.append(dialog);

    const event = press({ key: "f", code: "KeyF", ctrlKey: true }, field);

    expect(run).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("does nothing while no document is open", () => {
    const run = vi.fn();
    renderHook(() => useViewerFindZoomKeys(false, run));

    press({ key: "f", code: "KeyF", ctrlKey: true });

    expect(run).not.toHaveBeenCalled();
    expect(later).toHaveBeenCalledTimes(1);
  });
});
