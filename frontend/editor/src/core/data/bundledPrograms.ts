/**
 * The programs the Windows package ships beside Scripta, each run as a separate program under its own licence. Keep
 * in step with the "Bundled tools and licences" step of .github/workflows/windows.yml, which writes the same list to
 * tools\README.txt, and with the runtimes the package and launcher are built with. Each version is the one pinned in
 * installer/bundled-programs.json (aboutPage.test.ts checks this).
 */
export interface BundledProgram {
  name: string;
  /** What Scripta uses it for, in English; the translation key is `settings.bundled.use.<id>`. */
  use: string;
  id: string;
  /** The exact version the package ships. */
  version: string;
  licence: string;
  source: string;
}

export const BUNDLED_PROGRAMS: BundledProgram[] = [
  {
    id: "java",
    version: "25.0.5.1 (Temurin build 25.0.5.1+2)",
    name: "Java runtime (Eclipse Temurin OpenJDK 25)",
    use: "Runs Scripta's engine",
    licence: "GPL-2.0 with Classpath Exception",
    source: "https://adoptium.net/",
  },
  {
    id: "dotnet",
    version: "10.0.16",
    name: ".NET 10 runtime and WebView2 loader",
    use: "Runs Scripta's window",
    licence: "MIT; BSD-3-Clause",
    source: "https://github.com/dotnet/runtime",
  },
  {
    id: "libreoffice",
    version: "26.8.4.1",
    name: "LibreOffice",
    use: "Converts to and from Office documents",
    licence: "MPL-2.0",
    source: "https://www.libreoffice.org/download/source-code/",
  },
  {
    id: "tesseract",
    version: "5.5.6",
    name: "Tesseract OCR",
    use: "Recognises text in scans",
    licence: "Apache-2.0",
    source: "https://github.com/tesseract-ocr/tesseract",
  },
  {
    id: "ghostscript",
    version: "10.08.1",
    name: "Ghostscript",
    use: "Compresses and converts PDFs",
    licence: "AGPL-3.0",
    source: "https://ghostscript.com/releases/gsdnld.html",
  },
  {
    id: "qpdf",
    version: "12.4.4",
    name: "qpdf",
    use: "Repairs and optimises PDFs",
    licence: "Apache-2.0",
    source: "https://github.com/qpdf/qpdf",
  },
  {
    id: "poppler",
    version: "26.09.0",
    name: "Poppler",
    use: "Converts PDFs to HTML and images",
    licence: "GPL-2.0 / GPL-3.0",
    source: "https://poppler.freedesktop.org/",
  },
  {
    id: "imagemagick",
    version: "7.1.2-38",
    name: "ImageMagick",
    use: "Converts images",
    licence: "ImageMagick",
    source: "https://imagemagick.org/script/license.php",
  },
  {
    id: "calibre",
    version: "9.20.0",
    name: "calibre",
    use: "Converts e-books",
    licence: "GPL-3.0",
    source: "https://github.com/kovidgoyal/calibre",
  },
  {
    id: "weasyprint",
    version: "70.0",
    name: "WeasyPrint",
    use: "Converts web pages and Markdown to PDF",
    licence: "BSD-3-Clause",
    source: "https://github.com/Kozea/WeasyPrint",
  },
  {
    id: "python",
    version: "3.14.11",
    name: "Python, OpenCV, NumPy, Pillow, pdf2image, OCRmyPDF",
    use: "Runs image and OCR helpers",
    licence: "PSF, Apache-2.0, BSD, HPND, MIT, MPL-2.0",
    source: "https://pypi.org/",
  },
];
