import { splitFileName } from "@app/utils/fileUtils";

/**
 * What a tool's result is called, so Save as never suggests the original's name: "report.pdf" compressed is
 * "report compressed.pdf", merged "report merged.pdf". A result in another format keeps the plain name with its new
 * extension ("report.docx" converted is "report.pdf"), since that can't be mistaken for the original. Several results
 * from one document are numbered: "report split 1.pdf". The launcher adds a number when the name is taken in the
 * folder Save as opens in.
 */

/** The word each tool adds, in English; the translation key is `resultNames.<operationType>`. */
const WORDS: Record<string, string> = {
  accessibilityBasics: "accessible",
  addAttachments: "with attachments",
  addPageNumbers: "numbered",
  addPassword: "protected",
  addStamp: "stamped",
  adjustContrast: "adjusted",
  autoRotate: "rotated",
  automate: "automated",
  batesNumbering: "Bates",
  bookletImposition: "booklet",
  certSign: "signed",
  changeMetadata: "properties",
  changePermissions: "permissions",
  compress: "compressed",
  convert: "converted",
  createPortfolio: "portfolio",
  crop: "cropped",
  editLinks: "links",
  editTableOfContents: "bookmarks",
  extractImages: "image",
  extractPages: "pages",
  flatten: "flattened",
  headerFooter: "header and footer",
  merge: "merged",
  ocr: "OCR",
  overlayPdfs: "overlaid",
  pageLabels: "labelled",
  pageLayout: "layout",
  pdfToSinglePage: "single page",
  redact: "redacted",
  removeAnnotations: "no annotations",
  removeBlanks: "no blank pages",
  removeCertSign: "unsigned",
  removeImage: "no images",
  removePages: "pages removed",
  removePassword: "unlocked",
  reorganizePages: "reordered",
  repair: "repaired",
  replaceColor: "recoloured",
  rotate: "rotated",
  sanitize: "sanitised",
  scalePages: "resized",
  scannerImageSplit: "photo",
  sign: "signed",
  split: "split",
  timestampPdf: "timestamped",
  unlockPDFForms: "forms unlocked",
  watermark: "watermarked",
};

export type Translate = (key: string, fallback: string) => string;

/** The word `operationType` adds to a result's name, translated. */
export function resultWord(operationType: string, translate: Translate): string {
  return translate(`resultNames.${operationType}`, WORDS[operationType] ?? "edited");
}

/**
 * Renames a tool's `outputs`, made from `inputNames` (the successful inputs, in order), after the tool. Outputs that
 * can't be matched to an input (several inputs, a different number of outputs) keep the names the engine gave them.
 */
export function nameResults(
  outputs: File[],
  inputNames: string[],
  operationType: string,
  translate: Translate,
): File[] {
  if (outputs.length === 0 || inputNames.length === 0) return outputs;
  const word = resultWord(operationType, translate);
  const rename = (output: File, inputName: string, number?: number) => {
    const [base, inputExtension] = splitFileName(inputName);
    const [, outputExtension] = splitFileName(output.name);
    const extension = outputExtension || inputExtension;
    const changesFormat = extension.toLowerCase() !== inputExtension.toLowerCase();
    const parts = [base || "document"];
    if (!changesFormat || number !== undefined) parts.push(word);
    if (number !== undefined) parts.push(String(number));
    const name = parts.join(" ") + extension;
    return name === output.name
      ? output
      : new File([output], name, { type: output.type, lastModified: output.lastModified });
  };

  if (outputs.length === inputNames.length) return outputs.map((output, i) => rename(output, inputNames[i]));
  if (outputs.length === 1) return [rename(outputs[0], inputNames[0])];
  if (inputNames.length === 1) return outputs.map((output, i) => rename(output, inputNames[0], i + 1));
  return outputs;
}

/** A ZIP of several results, named after the first without its number: "report split 1.pdf" gives "report split.zip". */
export function zipNameFor(files: File[], operationType: string): string {
  const stem = splitFileName(files[0]?.name ?? "")[0].replace(/ \d+$/, "").trim();
  return `${stem || operationType}.zip`;
}
