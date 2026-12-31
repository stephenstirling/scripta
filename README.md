<p align="center">
  <img src="frontend/editor/src/core/assets/brand/modern-logo/LoginLightModeHeader.svg" alt="Scripta" width="186">
</p>

<p align="center">
  <strong>Self-hosted PDF tools you own.</strong><br>
  Edit, sign, convert, number and organise PDFs on your own server.
</p>

<p align="center">
  <a href="https://github.com/stephenstirling/scripta/actions/workflows/ci.yml"><img src="https://github.com/stephenstirling/scripta/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT"></a>
  <a href="https://buymeacoffee.com/stephenstirling"><img src="https://img.shields.io/badge/buy%20me%20a%20coffee-support-FFDD00?logo=buymeacoffee&logoColor=black" alt="Buy me a coffee"></a>
</p>

---

Scripta is a web-based PDF toolkit you run yourself. It has 50+ tools, including merging, splitting,
OCR, redaction, compression, conversion, certificate signing, form filling, comparison and a text
editor. Files are processed on your server and never sent to a third party.

## What Scripta adds

- **Bates numbering**: stamps a prefix, a zero-padded number and a suffix (e.g. `ACME000001`) on
  every page across a whole set of PDFs. Numbering continues from one file to the next in the
  order you list them. Optionally names each output file after its Bates range.
- **Header & Footer**: up to six text slots (left, centre and right in the header and footer) in
  one pass, with `{n}`, `{total}`, `{filename}` and `{date}` tokens and a page range.
- **Correct placement on rotated and cropped pages**: page numbers, headers, footers and Bates
  labels follow each page's rotation and visible area. On scanned or rotated pages they land in the
  corner you picked and read upright.
- **Non-Latin text**: Cyrillic, Greek, Chinese, Japanese, Korean, Arabic, Hebrew, Thai and more work
  in page numbers, headers and Bates labels. A Unicode font is embedded automatically.
- **PDF/X for print**: PDF/X-1a, PDF/X-3 or PDF/X-4, with colours converted to CMYK and the print profile
  embedded (X-1a and X-4 need Ghostscript 10.05 or newer; the Windows app bundles it).
- **Keeping PDF/A and PDF/X after edits**: when a file that was PDF/A, PDF/X or PDF/E is changed, Scripta says the
  edit may have broken the standard and, for PDF/A and PDF/X, opens Convert ready to make it again.
- **Windows integration** (the Windows app): double-clicking a PDF or using *Open with* opens it in Scripta, in the
  window already open if there is one. Scripta is listed as a PDF program, so it can be chosen in *Settings > Apps >
  Default apps* (or with Integra's *Set as default*). Select several PDFs in File Explorer, right-click and choose
  *Show more options > Combine into one PDF with Scripta* to open them together in the merge tool.

## Run it

### Docker (recommended, including Synology)

```bash
docker run -d --name scripta -p 8080:8080 \
  -v ./scripta/config:/configs \
  -v ./scripta/data:/usr/share/tessdata \
  ghcr.io/stephenstirling/scripta:latest
```

Then open <http://localhost:8080>. A compose file is in [`docker/compose/docker-compose.yml`](docker/compose/docker-compose.yml).
Images are published by the **Docker image** workflow (run it manually or push a `v*` tag). It
builds everything from this repository: `scripta-base` (the PDF toolchain: LibreOffice, Calibre,
Ghostscript, QPDF, ImageMagick, OCRmyPDF), then `scripta` on top of it.

To build the images yourself:

```bash
docker build -t ghcr.io/stephenstirling/scripta-base:latest docker/base
docker build -t ghcr.io/stephenstirling/scripta:latest -f docker/embedded/Dockerfile .
```

### Build from source

Requires JDK 25 and Node 22.

```bash
# backend + bundled frontend on :8080
./gradlew bootRun -PbuildWithFrontend=true

# or run them separately while developing
./gradlew :stirling-pdf:bootRun          # backend on :8080
cd frontend && npm ci && npx vite editor --mode core   # frontend on :5173
```

## Tests

```bash
./gradlew build -PnoSpotless                                   # backend
cd frontend && npx vitest run --root editor --project core     # frontend
```

## Credits and license

Scripta is a fork of the MIT-licensed core of [Stirling-PDF](https://github.com/Stirling-Tools/stirling-pdf)
by Stirling PDF Inc. and its contributors. Thank you to everyone who built it. The original
copyright notice is kept in [LICENSE](LICENSE).

Upstream's proprietary and SaaS modules (`app/proprietary`, `app/saas`, `engine`, and the
`proprietary`, `desktop`, `saas`, `cloud`, `portal` and `portal-saas` frontend layers) are under a
separate license and are **not** included here. Scripta is built from the MIT-licensed code only,
plus its own additions, which are also MIT-licensed.

Scripta is an independent project and is not affiliated with or endorsed by Stirling PDF Inc.

## Signed Windows downloads

From 3.5.1, `Scripta.exe`, the setup and its uninstaller are signed with Scripta's own certificate,
"CN=Scripta, O=Stephen Stirling", whose thumbprint is:

`700ADB18219A06636D0AF759BAD64E1A9BFB3353`

The certificate is self-signed, so Windows doesn't show Scripta as a verified publisher, and you never need to
add it to Windows' trusted list. To check a download, right-click it and open Properties > Digital Signatures >
Details > View Certificate > Details > Thumbprint. Integra checks it for you: each release's `integra-app.json`
names this thumbprint, and Integra won't run a setup signed by anything else. See [docs/signing.md](docs/signing.md).

## Source code of the included programs

The Windows version includes other programs, such as LibreOffice, Ghostscript, Tesseract and a Java runtime.
Each runs separately and keeps its own licence; Settings > About lists them all.

Several of those licences ask that you can get the program's source code. It is published once, on its own
release page, [sources-1](https://github.com/stephenstirling/scripta/releases/tag/sources-1), with one download for
each of those programs. It holds the exact source of the versions Scripta includes, and of the libraries they
carry, including the Java libraries. Each download has a `SOURCES.txt` that lists every file in it with its SHA-256
and where it came from. A new set is published only when an included program changes version, and every Scripta
release links to the set that matches it. You don't need any of it to install or use Scripta.

The versions are pinned in [`installer/bundled-sources.json`](installer/bundled-sources.json), and a release
stops if any archive is missing or doesn't match its pin.

## Support

If Scripta saves you an Acrobat subscription, you can [buy me a coffee](https://buymeacoffee.com/stephenstirling).
