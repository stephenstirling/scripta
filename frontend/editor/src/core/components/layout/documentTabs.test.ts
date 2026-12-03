import { describe, expect, it } from "vitest";
import { moveTab, stepTab, tabShortcut } from "@app/components/layout/documentTabs";
import type { FileId } from "@app/types/file";

const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);
const ids = ["a", "b", "c"] as FileId[];

describe("tabShortcut", () => {
  it("reads the desktop editor's tab keys", () => {
    expect(tabShortcut(key({ key: "Tab", ctrlKey: true }))).toBe("next");
    expect(tabShortcut(key({ key: "Tab", ctrlKey: true, shiftKey: true }))).toBe("previous");
    expect(tabShortcut(key({ key: "PageDown", ctrlKey: true }))).toBe("next");
    expect(tabShortcut(key({ key: "PageUp", ctrlKey: true }))).toBe("previous");
    expect(tabShortcut(key({ key: "w", ctrlKey: true }))).toBe("close");
    expect(tabShortcut(key({ key: "w", metaKey: true }))).toBe("close");
    expect(tabShortcut(key({ key: "F4", ctrlKey: true }))).toBe("close");
  });

  it("leaves other keys alone", () => {
    expect(tabShortcut(key({ key: "Tab" }))).toBeNull();
    expect(tabShortcut(key({ key: "w" }))).toBeNull();
    expect(tabShortcut(key({ key: "W", ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(tabShortcut(key({ key: "F4", altKey: true }))).toBeNull();
  });
});

describe("stepTab", () => {
  it("wraps round in both directions", () => {
    expect(stepTab(ids, "c" as FileId, 1)).toBe("a");
    expect(stepTab(ids, "a" as FileId, -1)).toBe("c");
    expect(stepTab(ids, "b" as FileId, 1)).toBe("c");
  });

  it("has nowhere to go with one document", () => {
    expect(stepTab(["a"] as FileId[], "a" as FileId, 1)).toBeNull();
  });
});

describe("moveTab", () => {
  it("drops a tab before or after another", () => {
    expect(moveTab(ids, "c" as FileId, "a" as FileId, "before")).toEqual(["c", "a", "b"]);
    expect(moveTab(ids, "a" as FileId, "c" as FileId, "after")).toEqual(["b", "c", "a"]);
  });

  it("returns the same order when nothing moves", () => {
    expect(moveTab(ids, "a" as FileId, "b" as FileId, "before")).toBe(ids);
    expect(moveTab(ids, "a" as FileId, "a" as FileId, "after")).toBe(ids);
  });
});
