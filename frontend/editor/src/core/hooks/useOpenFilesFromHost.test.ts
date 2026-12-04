import { describe, expect, it } from "vitest";
import { isOpenFilesRequest, isScanRequest } from "@app/hooks/useOpenFilesFromHost";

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
    expect(isOpenFilesRequest({ type: "scripta.openFiles", mode: "browse", files: [] })).toBe(false);
    expect(isOpenFilesRequest({ type: "scripta.openFiles", mode: "open", files: [{ name: "a.pdf" }] })).toBe(false);
    expect(isOpenFilesRequest("scripta.openFiles")).toBe(false);
    expect(isOpenFilesRequest(null)).toBe(false);
  });

  it("accepts every right-click action", () => {
    for (const mode of ["convert", "compress", "ocr"]) {
      expect(
        isOpenFilesRequest({ type: "scripta.openFiles", mode, files: [{ name: "a.docx", url: "https://scripta.files/1" }] }),
      ).toBe(true);
    }
  });

  it("recognises only the scan task", () => {
    expect(isScanRequest({ type: "scripta.hostAction", action: "scan" })).toBe(true);
    expect(isScanRequest({ type: "scripta.hostAction", action: "browse" })).toBe(false);
    expect(isScanRequest({ type: "scripta.openFiles", action: "scan" })).toBe(false);
    expect(isScanRequest(undefined)).toBe(false);
  });
});
