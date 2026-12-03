package scripta.software.core.utils;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import scripta.software.core.utils.PdfXStandard.GhostscriptVersion;

class PdfXStandardTest {

    private static final GhostscriptVersion OLD = new GhostscriptVersion(10, 2);
    private static final GhostscriptVersion NEW = new GhostscriptVersion(10, 5);
    private static final Path PROFILE = Path.of("/work/cmyk.icc");

    @Test
    @DisplayName("Ghostscript before 10.05 makes only X-3, with the bare switch")
    void oldGhostscriptMakesX3() {
        assertThat(PdfXStandard.X_3.supportedBy(OLD)).isTrue();
        assertThat(PdfXStandard.X_1A.supportedBy(OLD)).isFalse();
        assertThat(PdfXStandard.X_4.supportedBy(OLD)).isFalse();
        assertThat(PdfXStandard.X_3.ghostscriptSwitches(OLD, PROFILE)).contains("-dPDFX");
    }

    @Test
    @DisplayName("Ghostscript 10.05 and later is told the part by number")
    void newGhostscriptTakesTheNumber() {
        assertThat(PdfXStandard.X_1A.ghostscriptSwitches(NEW, PROFILE)).contains("-dPDFX=1");
        assertThat(PdfXStandard.X_3.ghostscriptSwitches(NEW, PROFILE)).contains("-dPDFX=3");
        assertThat(PdfXStandard.X_4.ghostscriptSwitches(NEW, PROFILE)).contains("-dPDFX=4");
    }

    @Test
    @DisplayName("X-1a and X-3 are PDF 1.3, which flattens transparency; X-4 keeps it in PDF 1.6")
    void compatibilityLevels() {
        assertThat(PdfXStandard.X_1A.ghostscriptSwitches(NEW, PROFILE))
                .contains("-dCompatibilityLevel=1.3");
        assertThat(PdfXStandard.X_3.ghostscriptSwitches(NEW, PROFILE))
                .contains("-dCompatibilityLevel=1.3");
        assertThat(PdfXStandard.X_4.ghostscriptSwitches(NEW, PROFILE))
                .contains("-dCompatibilityLevel=1.6");
    }

    @Test
    @DisplayName("every part converts colour to CMYK against the profile it embeds")
    void convertsToCmyk() {
        List<String> switches = PdfXStandard.X_4.ghostscriptSwitches(NEW, PROFILE);
        assertThat(switches)
                .contains(
                        "-sColorConversionStrategy=CMYK",
                        "-sProcessColorModel=DeviceCMYK",
                        "-sDEVICE=pdfwrite",
                        "-dEmbedAllFonts=true");
        assertThat(switches).anyMatch(s -> s.startsWith("-sOutputICCProfile=") && s.endsWith("cmyk.icc"));
    }

    @Test
    @DisplayName("the definition file carries the version and a PDF/X output intent with the profile")
    void definitionFile() {
        String x1a = PdfXStandard.X_1A.definitionFile(PROFILE, "Report");
        assertThat(x1a)
                .contains("/GTS_PDFXVersion (PDF/X-1:2001)")
                .contains("/GTS_PDFXConformance (PDF/X-1a:2001)")
                .contains("/S /GTS_PDFX")
                .contains("/DestOutputProfile {icc_PDFX}")
                .contains("cmyk.icc) (r) file");
        assertThat(PdfXStandard.X_4.definitionFile(PROFILE, "Report"))
                .contains("/GTS_PDFXVersion (PDF/X-4)")
                .doesNotContain("GTS_PDFXConformance");
    }

    @Test
    @DisplayName("titles and paths are escaped for PostScript")
    void escapesPostScriptStrings() {
        assertThat(PdfXStandard.psString("a (b) c\\d")).isEqualTo("(a \\(b\\) c\\\\d)");
        assertThat(PdfXStandard.X_3.definitionFile(PROFILE, "Q3 (draft)"))
                .contains("/Title (Q3 \\(draft\\))");
    }

    @Test
    @DisplayName("gs --version output is read as major and minor")
    void parsesVersion() {
        assertThat(GhostscriptVersion.parse("10.05.1\n")).contains(new GhostscriptVersion(10, 5));
        assertThat(GhostscriptVersion.parse("9.56")).contains(new GhostscriptVersion(9, 56));
        assertThat(GhostscriptVersion.parse("")).isEmpty();
        assertThat(GhostscriptVersion.parse(null)).isEmpty();
        assertThat(new GhostscriptVersion(11, 0).atLeast(NEW)).isTrue();
        assertThat(new GhostscriptVersion(9, 56).atLeast(NEW)).isFalse();
        assertThat(NEW.toString()).isEqualTo("10.05");
    }
}
