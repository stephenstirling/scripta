import { describe, expect, it } from "vitest";
import { detectPdfStandard } from "@app/services/pdfStandard";

describe("detectPdfStandard", () => {
  it("reads PDF/A from XMP in both attribute and element form", () => {
    expect(detectPdfStandard('<rdf:Description pdfaid:part="2" pdfaid:conformance="B"/>')).toEqual({
      label: "PDF/A-2b",
      convertTo: { toExtension: "pdfa", outputFormat: "pdfa-2b" },
    });
    expect(
      detectPdfStandard("<pdfaid:part>1</pdfaid:part><pdfaid:conformance>A</pdfaid:conformance>")?.convertTo?.outputFormat,
    ).toBe("pdfa-1a");
    expect(detectPdfStandard('pdfaid:part="1" pdfaid:conformance="B"')?.convertTo?.outputFormat).toBe("pdfa-1");
  });

  it("remakes level u at level b, and names PDF/A-4 without offering to remake it", () => {
    expect(detectPdfStandard('pdfaid:part="3" pdfaid:conformance="U"')?.convertTo?.outputFormat).toBe("pdfa-3b");
    expect(detectPdfStandard('pdfaid:part="4"')).toEqual({ label: "PDF/A-4b" });
  });

  it("reads PDF/X from the document information and XMP", () => {
    expect(detectPdfStandard("/GTS_PDFXVersion (PDF/X-1:2001) /GTS_PDFXConformance (PDF/X-1a:2001)")?.label).toBe("PDF/X-1a");
    expect(detectPdfStandard("/GTS_PDFXVersion (PDF/X-3:2002)")?.convertTo?.outputFormat).toBe("pdfx-3");
    expect(detectPdfStandard("<pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion>")?.convertTo?.outputFormat).toBe(
      "pdfx-4",
    );
  });

  it("names PDF/E, which Scripta can't make", () => {
    expect(detectPdfStandard("<pdfe:ISO_PDFEVersion>PDF/E-1</pdfe:ISO_PDFEVersion>")).toEqual({
      label: "PDF/E-1",
    });
  });

  it("finds nothing in an ordinary PDF", () => {
    expect(detectPdfStandard("%PDF-1.7 /Title (Quarterly report)")).toBeNull();
  });
});
