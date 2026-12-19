import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFileMenuKeys } from "@app/components/layout/useFileMenuKeys";

const viewerKeys = vi.fn();
document.addEventListener("keydown", viewerKeys);
afterEach(() => viewerKeys.mockClear());

const press = (
  init: KeyboardEventInit,
  target: EventTarget = document.body,
) => {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
};

describe("useFileMenuKeys", () => {
  it("runs the command before the viewer's own Ctrl+S can apply edits", () => {
    const run = vi.fn();
    renderHook(() => useFileMenuKeys(run, false));

    const event = press({ key: "s", code: "KeyS", ctrlKey: true });

    expect(run).toHaveBeenCalledWith("save");
    expect(event.defaultPrevented).toBe(true);
    expect(viewerKeys).not.toHaveBeenCalled();
  });

  it("leaves Ctrl+S to a tool that saves its own work, but still takes Save as", () => {
    const run = vi.fn();
    renderHook(() => useFileMenuKeys(run, true));

    press({ key: "s", code: "KeyS", ctrlKey: true });
    expect(run).not.toHaveBeenCalled();
    expect(viewerKeys).toHaveBeenCalledTimes(1);

    press({ key: "S", code: "KeyS", ctrlKey: true, shiftKey: true });
    expect(run).toHaveBeenCalledWith("saveAs");
  });

  it("lets other keys through untouched", () => {
    const run = vi.fn();
    renderHook(() => useFileMenuKeys(run, false));

    const event = press({ key: "f", code: "KeyF", ctrlKey: true });

    expect(run).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(viewerKeys).toHaveBeenCalledTimes(1);
  });

  it("works while a field that stops key events has focus", () => {
    const run = vi.fn();
    renderHook(() => useFileMenuKeys(run, false));
    const field = document.createElement("input");
    field.addEventListener("keydown", (e) => e.stopPropagation());
    document.body.appendChild(field);

    press({ key: "n", code: "KeyN", ctrlKey: true }, field);

    expect(run).toHaveBeenCalledWith("new");
    field.remove();
  });

  it("stops listening when the menu unmounts", () => {
    const run = vi.fn();
    const { unmount } = renderHook(() => useFileMenuKeys(run, false));
    unmount();

    press({ key: "p", code: "KeyP", ctrlKey: true });
    expect(run).not.toHaveBeenCalled();
  });
});
