import { afterEach, describe, expect, it, vi } from "vitest";
import { isHostKey, replayHostKey } from "@app/services/hostKeys";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("hostKeys", () => {
  it("accepts only a complete key message", () => {
    expect(
      isHostKey({ type: "scripta.key", key: "n", code: "KeyN", shift: false }),
    ).toBe(true);
    expect(isHostKey({ type: "scripta.key", key: "n", code: "KeyN" })).toBe(
      false,
    );
    expect(
      isHostKey({
        type: "scripta.files",
        key: "n",
        code: "KeyN",
        shift: false,
      }),
    ).toBe(false);
    expect(isHostKey(null)).toBe(false);
  });

  it("presses the key with Ctrl in the focused field, where the page's listeners see it", () => {
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    const seen = vi.fn();
    window.addEventListener("keydown", seen, true);

    replayHostKey({ type: "scripta.key", key: "S", code: "KeyS", shift: true });

    window.removeEventListener("keydown", seen, true);
    const event = seen.mock.calls[0][0] as KeyboardEvent;
    expect(event.target).toBe(field);
    expect(event).toMatchObject({
      key: "S",
      code: "KeyS",
      ctrlKey: true,
      shiftKey: true,
    });
  });
});
