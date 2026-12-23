import { describe, expect, it } from "vitest";
import { fileKindLabel } from "@app/utils/fileKind";

const english = (_key: string, fallback: string, values?: Record<string, string>) =>
  fallback.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values?.[name] ?? "");

describe("fileKindLabel", () => {
  it("says what a file is in words, not as a media type", () => {
    expect(fileKindLabel({ name: "report.pdf", type: "application/pdf" }, english)).toBe("PDF");
    expect(fileKindLabel({ name: "report.DOCX", type: "" }, english)).toBe("Word document");
    expect(fileKindLabel({ name: "pages.zip", type: "application/zip" }, english)).toBe("ZIP archive");
  });

  it("falls back to the media type for PDFs, then the extension, then just File", () => {
    expect(fileKindLabel({ name: "noextension", type: "application/pdf" }, english)).toBe("PDF");
    expect(fileKindLabel({ name: "drawing.dwg", type: "" }, english)).toBe("DWG file");
    expect(fileKindLabel({ name: "noextension", type: "" }, english)).toBe("File");
  });
});
