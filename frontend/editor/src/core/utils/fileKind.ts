import { splitFileName } from "@app/utils/fileUtils";

export type Translate = (key: string, fallback: string, values?: Record<string, string>) => string;

/** Kinds by extension, as Windows' Explorer would put them; the translation key is `fileKind.<kind>`. */
const KINDS: Record<string, [kind: string, english: string]> = {
  pdf: ["pdf", "PDF"],
  doc: ["word", "Word document"],
  docx: ["word", "Word document"],
  odt: ["odt", "OpenDocument text"],
  rtf: ["rtf", "Rich text"],
  txt: ["text", "Text"],
  md: ["markdown", "Markdown"],
  html: ["html", "Web page"],
  htm: ["html", "Web page"],
  xls: ["excel", "Excel workbook"],
  xlsx: ["excel", "Excel workbook"],
  ods: ["ods", "OpenDocument spreadsheet"],
  csv: ["csv", "CSV"],
  ppt: ["powerpoint", "PowerPoint presentation"],
  pptx: ["powerpoint", "PowerPoint presentation"],
  odp: ["odp", "OpenDocument presentation"],
  png: ["png", "PNG image"],
  jpg: ["jpeg", "JPEG image"],
  jpeg: ["jpeg", "JPEG image"],
  gif: ["gif", "GIF image"],
  tif: ["tiff", "TIFF image"],
  tiff: ["tiff", "TIFF image"],
  webp: ["webp", "WebP image"],
  bmp: ["bmp", "Bitmap image"],
  svg: ["svg", "SVG image"],
  zip: ["zip", "ZIP archive"],
  epub: ["epub", "EPUB e-book"],
  json: ["json", "JSON"],
  xml: ["xml", "XML"],
  eml: ["email", "Email message"],
};

/** What a file is, in words ("PDF", "Word document"), rather than its media type ("application/pdf"). */
export function fileKindLabel(file: { name: string; type?: string }, translate: Translate): string {
  const extension = splitFileName(file.name)[1].slice(1).toLowerCase();
  const known = KINDS[extension];
  if (known) return translate(`fileKind.${known[0]}`, known[1]);
  if (file.type === "application/pdf") return translate("fileKind.pdf", "PDF");
  if (extension) return translate("fileKind.other", "{{extension}} file", { extension: extension.toUpperCase() });
  return translate("fileKind.unknown", "File");
}

