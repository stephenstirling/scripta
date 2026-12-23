/**
 * The programs the Windows package ships beside Scripta, each run as a separate program under its own licence. Keep
 * in step with the "Bundled tools and licences" step of .github/workflows/windows.yml, which writes the same list to
 * tools\README.txt, and with the runtimes the package and launcher are built with.
 */
export interface BundledProgram {
  name: string;
  /** What Scripta uses it for, in English; the translation key is `settings.bundled.use.<id>`. */
  use: string;
  id: string;
  licence: string;
  source: string;
}

export const BUNDLED_PROGRAMS: BundledProgram[] = [
  {
    id: "java",
    name: "Java runtime (Azul Zulu OpenJDK 25)",
    use: "Runs Scripta's engine",
    licence: "GPL-2.0 with Classpath Exception",
    source: "https://openjdk.org/",
  },
  {
    id: "dotnet",
    name: ".NET 8 runtime and WebView2 loader",
    use: "Runs Scripta's window",
    licence: "MIT; BSD-3-Clause",
    source: "https://github.com/dotnet/runtime",
  },
  {
    id: "libreoffice",
    name: "LibreOffice",
    use: "Converts to and from Office documents",
    licence: "MPL-2.0",
    source: "https://www.libreoffice.org/download/source-code/",
  },
  {
    id: "tesseract",
    name: "Tesseract OCR",
    use: "Recognises text in scans",
    licence: "Apache-2.0",
    source: "https://github.com/tesseract-ocr/tesseract",
  },
  {
    id: "ghostscript",
    name: "Ghostscript",
    use: "Compresses and converts PDFs",
    licence: "AGPL-3.0",
    source: "https://ghostscript.com/releases/gsdnld.html",
  },
  {
    id: "qpdf",
    name: "qpdf",
    use: "Repairs and optimises PDFs",
    licence: "Apache-2.0",
    source: "https://github.com/qpdf/qpdf",
  },
  {
    id: "poppler",
    name: "Poppler",
    use: "Converts PDFs to HTML and images",
    licence: "GPL-2.0 / GPL-3.0",
    source: "https://poppler.freedesktop.org/",
  },
  {
    id: "imagemagick",
    name: "ImageMagick",
    use: "Converts images",
    licence: "ImageMagick",
    source: "https://imagemagick.org/script/license.php",
  },
  {
    id: "calibre",
    name: "calibre",
    use: "Converts e-books",
    licence: "GPL-3.0",
    source: "https://github.com/kovidgoyal/calibre",
  },
  {
    id: "weasyprint",
    name: "WeasyPrint",
    use: "Converts web pages and Markdown to PDF",
    licence: "BSD-3-Clause",
    source: "https://github.com/Kozea/WeasyPrint",
  },
  {
    id: "python",
    name: "Python, OpenCV, NumPy, Pillow, pdf2image, OCRmyPDF",
    use: "Runs image and OCR helpers",
    licence: "PSF, Apache-2.0, BSD, HPND, MIT, MPL-2.0",
    source: "https://pypi.org/",
  },
];
