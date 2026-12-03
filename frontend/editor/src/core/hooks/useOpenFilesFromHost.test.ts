import { describe, expect, it } from "vitest";
import { isOpenFilesRequest } from "@app/hooks/useOpenFilesFromHost";

describe("isOpenFilesRequest", () => {
  it("accepts an open or combine request with named files", () => {
    expect(
      isOpenFilesRequest({
        type: "scripta.openFiles",
        mode: "combine",
        files: [{ name: "a.pdf", url: "https://scripta.files/1" }],
      }),
    ).toBe(true);
  });

  it("rejects other messages, unknown modes and malformed files", () => {
    expect(isOpenFilesRequest({ type: "scripta.ready" })).toBe(false);
    expect(isOpenFilesRequest({ type: "scripta.openFiles", mode: "print", files: [] })).toBe(false);
    expect(isOpenFilesRequest({ type: "scripta.openFiles", mode: "open", files: [{ name: "a.pdf" }] })).toBe(false);
    expect(isOpenFilesRequest("scripta.openFiles")).toBe(false);
    expect(isOpenFilesRequest(null)).toBe(false);
  });
});
