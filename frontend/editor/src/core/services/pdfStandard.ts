/**
 * Which archiving or print standard a PDF says it meets, read from its identification: the XMP
 * metadata of PDF/A, PDF/E and PDF/X-4, and the document information of PDF/X-1a and X-3. A claim,
 * not a check: the file is not validated. Compressed metadata is not seen, so a miss means
 * "not known", never "not compliant".
 */
export interface PdfStandard {
  /** As people say it: "PDF/A-2b", "PDF/X-1a", "PDF/E-1". */
  label: string;
  /** The Convert tool's target that makes this standard again; absent when Scripta can't. */
  convertTo?: { toExtension: "pdfa" | "pdfx"; outputFormat: string };
}

// Identification sits near the start (XMP, Info) or the end (incremental updates) of the file.
const SCAN_BYTES = 2 * 1024 * 1024;

const PDFA_PART = /pdfaid:part(?:\s*=\s*["'](\d)["']|>\s*(\d)\s*<)/;
const PDFA_CONFORMANCE = /pdfaid:conformance(?:\s*=\s*["']([abu])["']|>\s*([abu])\s*<)/i;
const PDFX_VERSION =
  /(?:GTS_PDFXConformance|GTS_PDFXVersion)(?:\s*\(\s*(PDF\/X-[^)]+)\)|\s*=\s*["'](PDF\/X-[^"']+)["']|>\s*(PDF\/X-[^<]+)<)/g;
const PDFE_VERSION = /ISO_PDFEVersion(?:\s*=\s*["'](PDF\/E-[^"']+)["']|>\s*(PDF\/E-[^<]+)<)/;

const first = (match: RegExpMatchArray | null) => match?.slice(1).find((group) => group !== undefined);

/** The standard named in `text` (the file's bytes read as Latin-1), or null. */
export function detectPdfStandard(text: string): PdfStandard | null {
  const part = first(text.match(PDFA_PART));
  if (part) {
    const conformance = (first(text.match(PDFA_CONFORMANCE)) ?? "b").toLowerCase();
    const label = `PDF/A-${part}${conformance}`;
    // Scripta makes PDF/A-1 to 3 at levels a and b; a level u file is remade at b, its nearest.
    if (part >= "1" && part <= "3") {
      const level = conformance === "a" ? "a" : "b";
      const outputFormat = part === "1" && level === "b" ? "pdfa-1" : `pdfa-${part}${level}`;
      return { label, convertTo: { toExtension: "pdfa", outputFormat } };
    }
    return { label };
  }

  // X-1a files carry "PDF/X-1:2001" as the version and the part in the conformance.
  const xVersions = [...text.matchAll(PDFX_VERSION)].map((m) => first(m)!.trim());
  if (xVersions.length > 0) {
    const named = (prefix: string) => xVersions.some((v) => v.startsWith(prefix));
    if (named("PDF/X-1a")) return pdfx("PDF/X-1a", "pdfx-1a");
    if (named("PDF/X-3")) return pdfx("PDF/X-3", "pdfx-3");
    if (named("PDF/X-4")) return pdfx("PDF/X-4", "pdfx-4");
    return { label: xVersions[0].split(":")[0] };
  }

  const e = first(text.match(PDFE_VERSION));
  if (e) return { label: e.trim().split(":")[0] };
  return null;
}

function pdfx(label: string, outputFormat: string): PdfStandard {
  return { label, convertTo: { toExtension: "pdfx", outputFormat } };
}

/** Reads the start and end of a file and returns the standard it claims, or null. */
export async function readPdfStandard(file: Blob): Promise<PdfStandard | null> {
  const decoder = new TextDecoder("latin1");
  const head = decoder.decode(await file.slice(0, SCAN_BYTES).arrayBuffer());
  const tail =
    file.size > SCAN_BYTES ? decoder.decode(await file.slice(Math.max(SCAN_BYTES, file.size - SCAN_BYTES)).arrayBuffer()) : "";
  return detectPdfStandard(head + tail);
}
