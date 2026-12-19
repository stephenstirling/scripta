import { afterEach, describe, expect, it } from "vitest";
import type { ScriptaFileStub } from "@app/types/fileContext";
import {
  RECENT_LIMIT,
  loadRecentFiles,
  recentEntries,
  rememberOpened,
  saveRecentFiles,
} from "@app/services/recentFiles";

function stub(
  id: string,
  originalFileId: string,
  name = `${id}.pdf`,
): ScriptaFileStub {
  return { id, originalFileId, name } as unknown as ScriptaFileStub;
}

afterEach(() => localStorage.clear());

describe("recentFiles", () => {
  it("puts the files just opened first, once each, and keeps ten", () => {
    expect(rememberOpened(["a", "b", "c"], ["c"])).toEqual(["c", "a", "b"]);
    expect(rememberOpened(["a"], ["x", "y"])).toEqual(["x", "y", "a"]);
    const many = Array.from({ length: RECENT_LIMIT }, (_, i) => `f${i}`);
    expect(rememberOpened(many, ["new"])).toEqual([
      "new",
      ...many.slice(0, RECENT_LIMIT - 1),
    ]);
  });

  it("returns the same list when nothing moves, so callers can skip saving", () => {
    const ids = ["a", "b"];
    expect(rememberOpened(ids, ["a"])).toBe(ids);
    expect(rememberOpened(ids, [])).toBe(ids);
  });

  it("keeps the list across reloads and forgets it when cleared", () => {
    saveRecentFiles(["a", "b"]);
    expect(loadRecentFiles()).toEqual(["a", "b"]);
    saveRecentFiles([]);
    expect(loadRecentFiles()).toEqual([]);
  });

  it("ignores a stored value it didn't write", () => {
    localStorage.setItem("scripta.recentFiles", "{not json");
    expect(loadRecentFiles()).toEqual([]);
    localStorage.setItem("scripta.recentFiles", JSON.stringify(["a", 3, null]));
    expect(loadRecentFiles()).toEqual(["a"]);
  });

  it("shows each file's latest version, and skips files no longer in the library", () => {
    const leaves = [stub("b-v3", "b"), stub("a", "a")];
    expect(recentEntries(["b", "gone", "a"], leaves).map((s) => s.id)).toEqual([
      "b-v3",
      "a",
    ]);
  });
});
