import { describe, expect, it } from "vitest";
import { nameResults, resultWord } from "@app/utils/resultNames";

const english = (_key: string, fallback: string) => fallback;
const pdf = (name: string) => new File(["%PDF"], name, { type: "application/pdf" });
const names = (files: File[]) => files.map((file) => file.name);

describe("nameResults", () => {
  it("names a result after its tool, never the original's name", () => {
    expect(names(nameResults([pdf("report.pdf")], ["report.pdf"], "compress", english))).toEqual([
      "report compressed.pdf",
    ]);
    expect(names(nameResults([pdf("report.pdf")], ["report.pdf"], "ocr", english))).toEqual(["report OCR.pdf"]);
  });

  it("names a merge after its first document, whatever the engine called it", () => {
    expect(
      names(nameResults([pdf("merged_report.pdf")], ["report.pdf", "annex.pdf"], "merge", english)),
    ).toEqual(["report merged.pdf"]);
  });

  it("names each result after its own document when several are done at once", () => {
    expect(
      names(nameResults([pdf("a.pdf"), pdf("b.pdf")], ["a.pdf", "b.pdf"], "rotate", english)),
    ).toEqual(["a rotated.pdf", "b rotated.pdf"]);
  });

  it("numbers several results from one document", () => {
    expect(
      names(nameResults([pdf("report_1.pdf"), pdf("report_2.pdf")], ["report.pdf"], "split", english)),
    ).toEqual(["report split 1.pdf", "report split 2.pdf"]);
  });

  it("keeps the plain name when the format changes, since it can't be taken for the original", () => {
    expect(names(nameResults([pdf("report_converted.pdf")], ["report.docx"], "convert", english))).toEqual([
      "report.pdf",
    ]);
  });

  it("keeps the engine's names when outputs can't be matched to documents", () => {
    const outputs = [pdf("x.pdf"), pdf("y.pdf"), pdf("z.pdf")];
    expect(nameResults(outputs, ["a.pdf", "b.pdf"], "split", english)).toBe(outputs);
  });

  it("keeps the contents and type", () => {
    const [named] = nameResults([pdf("report.pdf")], ["report.pdf"], "compress", english);
    expect(named.type).toBe("application/pdf");
    expect(named.size).toBe(4);
  });

  it("uses the translation, and a plain word for a tool it doesn't know", () => {
    expect(resultWord("compress", (key) => `[${key}]`)).toBe("[resultNames.compress]");
    expect(resultWord("somethingNew", english)).toBe("edited");
  });
});
