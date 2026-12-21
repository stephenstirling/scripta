import { describe, expect, it } from "vitest";
import {
  fileMenuShortcut,
  fileMenuShortcutLabel,
} from "@app/components/layout/fileMenuShortcuts";

function key(
  key: string,
  mods: Partial<KeyboardEventInit> = {},
): KeyboardEvent {
  return new KeyboardEvent("keydown", {
    key,
    code: `Key${key.toUpperCase()}`,
    ctrlKey: true,
    ...mods,
  });
}

describe("fileMenuShortcut", () => {
  it("answers the file keys", () => {
    expect(fileMenuShortcut(key("n"))).toBe("new");
    expect(fileMenuShortcut(key("s"))).toBe("save");
    expect(fileMenuShortcut(key("S", { shiftKey: true }))).toBe("saveAs");
    expect(fileMenuShortcut(key("p"))).toBe("print");
    expect(fileMenuShortcut(key("p", { ctrlKey: false, metaKey: true }))).toBe(
      "print",
    );
  });

  it("reads the key's place, so another keyboard layout still works", () => {
    expect(
      fileMenuShortcut(
        new KeyboardEvent("keydown", { key: "ы", code: "KeyS", ctrlKey: true }),
      ),
    ).toBe("save");
  });

  it("leaves other combinations alone", () => {
    expect(fileMenuShortcut(key("s", { ctrlKey: false }))).toBeNull();
    expect(fileMenuShortcut(key("s", { altKey: true }))).toBeNull();
    expect(fileMenuShortcut(key("n", { shiftKey: true }))).toBeNull();
    expect(fileMenuShortcut(key("o"))).toBeNull();
    expect(fileMenuShortcut(key("w"))).toBeNull();
    expect(fileMenuShortcut(key("s", { repeat: true }))).toBeNull();
  });

  it("labels each command for Windows", () => {
    expect(fileMenuShortcutLabel("new")).toBe("Ctrl+N");
    expect(fileMenuShortcutLabel("saveAs")).toBe("Ctrl+Shift+S");
    expect(fileMenuShortcutLabel("close")).toBe("Ctrl+W");
  });
});
