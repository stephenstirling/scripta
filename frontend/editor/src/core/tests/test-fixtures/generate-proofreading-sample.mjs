import process from "node:process";
// One-off script: generate `proofreading-sample.pdf`, a page with one known spelling, grammar and
// style mistake each as page text, plus a comment (sticky note) and a form field whose text has a
// grammar mistake, for the spelling and grammar specs.
//
// Run with: node generate-proofreading-sample.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { PDFDocument, StandardFonts, rgb, PDFName, PDFString } from "@cantoo/pdf-lib";

const __dirname = dirname(fileURLToPath(import.meta.url));

export const PAGE_LINES = [
  "We recieved the letter yesterday.",
  "She go to the office every day.",
  "Please return back the signed form.",
];
export const COMMENT_TEXT = "They was late for the meeting.";
export const FIELD_TEXT = "He go to the bank every morning.";

async function main() {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([480, 360]);

  // Each line is its own text run, so a fix to one leaves the others as they were.
  PAGE_LINES.forEach((line, i) => {
    page.drawText(line, { x: 40, y: 310 - i * 34, size: 16, font: helv, color: rgb(0, 0, 0) });
  });

  const field = doc.getForm().createTextField("notes");
  field.setText(FIELD_TEXT);
  field.addToPage(page, { x: 40, y: 150, width: 380, height: 26, font: helv });

  const note = doc.context.obj({
    Type: PDFName.of("Annot"),
    Subtype: PDFName.of("Text"),
    Rect: [430, 300, 450, 320],
    Contents: PDFString.of(COMMENT_TEXT),
    T: PDFString.of("Reviewer"),
    NM: PDFString.of("proofread-comment"),
    Name: PDFName.of("Comment"),
    F: 4,
  });
  const ref = doc.context.register(note);
  const annots = page.node.Annots();
  if (annots) annots.push(ref);
  else page.node.set(PDFName.of("Annots"), doc.context.obj([ref]));

  const bytes = await doc.save();
  const out = join(__dirname, "proofreading-sample.pdf");
  writeFileSync(out, bytes);
  console.log(`wrote ${out} (${bytes.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
