package scripta.software.core.utils;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The PDF/X parts Scripta makes with Ghostscript's pdfwrite, and how to ask for each.
 *
 * <p>PDF/X is for printing: every colour is converted to CMYK against the profile named in the
 * file's output intent, and every font is embedded. X-1a and X-3 also forbid transparency, which
 * pdfwrite flattens because they are written as PDF 1.3. X-4 keeps transparency (PDF 1.6).
 *
 * <p>Ghostscript before 10.05 makes only X-3, switched on with a bare {@code -dPDFX}; 10.05 added
 * X-1a and X-4, chosen with {@code -dPDFX=1}, {@code 3} or {@code 4}. Ghostscript has no PDF/E
 * output, and no free tool checks PDF/X conformance, so callers check the structure afterwards.
 */
public enum PdfXStandard {
    X_1A("PDF/X-1a", "_PDFX-1a.pdf", "1.3", 1, "PDF/X-1:2001", "PDF/X-1a:2001", "pdfx-1a"),
    X_3("PDF/X-3", "_PDFX-3.pdf", "1.3", 3, "PDF/X-3:2002", null, "pdfx-3", "pdfx"),
    X_4("PDF/X-4", "_PDFX-4.pdf", "1.6", 4, "PDF/X-4", null, "pdfx-4");

    /** The Ghostscript release that added X-1a and X-4 and the numbered {@code -dPDFX}. */
    public static final GhostscriptVersion NUMBERED_PDFX = new GhostscriptVersion(10, 5);

    private final String displayName;
    private final String fileSuffix;
    private final String compatibilityLevel;
    private final int part;
    private final String pdfxVersion;
    private final String pdfxConformance;
    private final List<String> requestTokens;

    PdfXStandard(
            String displayName,
            String fileSuffix,
            String compatibilityLevel,
            int part,
            String pdfxVersion,
            String pdfxConformance,
            String... requestTokens) {
        this.displayName = displayName;
        this.fileSuffix = fileSuffix;
        this.compatibilityLevel = compatibilityLevel;
        this.part = part;
        this.pdfxVersion = pdfxVersion;
        this.pdfxConformance = pdfxConformance;
        this.requestTokens = List.of(requestTokens);
    }

    public String displayName() {
        return displayName;
    }

    public String fileSuffix() {
        return fileSuffix;
    }

    /** The value Ghostscript writes as {@code GTS_PDFXVersion}, which a print shop's check reads. */
    public String pdfxVersion() {
        return pdfxVersion;
    }

    /** The optional PDF/X-1a conformance marker written alongside the version. */
    public String pdfxConformance() {
        return pdfxConformance;
    }

    /** PDF version required by this part. */
    public String compatibilityLevel() {
        return compatibilityLevel;
    }

    /**
     * The standard a request names ({@code pdfx-1a}, {@code pdfx-3}, {@code pdfx-4}); a bare
     * {@code pdfx} or anything unknown is X-3, the part every Ghostscript can make.
     */
    public static PdfXStandard fromRequest(String token) {
        if (token == null) return X_3;
        String normalized = token.trim().toLowerCase(Locale.ROOT);
        return Arrays.stream(values())
                .filter(standard -> standard.requestTokens.contains(normalized))
                .findFirst()
                .orElse(X_3);
    }

    public boolean supportedBy(GhostscriptVersion version) {
        return this == X_3 || version.atLeast(NUMBERED_PDFX);
    }

    /**
     * The pdfwrite switches that make this part; the definition file and the input follow them.
     *
     * @param cmykProfile the CMYK profile colours are converted to, also embedded as the output
     *     intent by {@link #definitionFile}
     */
    public List<String> ghostscriptSwitches(GhostscriptVersion version, Path cmykProfile) {
        List<String> switches = new ArrayList<>();
        switches.add(version.atLeast(NUMBERED_PDFX) ? "-dPDFX=" + part : "-dPDFX");
        switches.add("-dCompatibilityLevel=" + compatibilityLevel);
        switches.add("-sDEVICE=pdfwrite");
        switches.add("-sColorConversionStrategy=CMYK");
        switches.add("-sProcessColorModel=DeviceCMYK");
        switches.add("-sOutputICCProfile=" + forwardSlashes(cmykProfile));
        switches.add("-dEmbedAllFonts=true");
        switches.add("-dSubsetFonts=true");
        return switches;
    }

    /**
     * PostScript run before the input: the identification Ghostscript copies into the document
     * information, and the output intent with the CMYK profile embedded, without which the file
     * is not PDF/X. Modelled on Ghostscript's own {@code lib/PDFX_def.ps}.
     */
    public String definitionFile(Path cmykProfile, String title) {
        String conformance =
                pdfxConformance == null
                        ? ""
                        : " /GTS_PDFXConformance " + psString(pdfxConformance);
        return """
                [ /GTS_PDFXVersion %s%s
                  /Title %s
                  /Trapped /False
                /DOCINFO pdfmark

                [/_objdef {icc_PDFX} /type /stream /OBJ pdfmark
                [{icc_PDFX} << /N 4 >> /PUT pdfmark
                [{icc_PDFX} %s (r) file /PUT pdfmark

                [/_objdef {OutputIntent_PDFX} /type /dict /OBJ pdfmark
                [{OutputIntent_PDFX} <<
                  /Type /OutputIntent
                  /S /GTS_PDFX
                  /OutputCondition (Commercial and specialty printing)
                  /OutputConditionIdentifier (Custom)
                  /RegistryName (http://www.color.org)
                  /Info (Ghostscript default CMYK)
                  /DestOutputProfile {icc_PDFX}
                >> /PUT pdfmark
                [{Catalog} <</OutputIntents [ {OutputIntent_PDFX} ]>> /PUT pdfmark
                """
                .formatted(
                        psString(pdfxVersion),
                        conformance,
                        psString(title),
                        psString(forwardSlashes(cmykProfile)));
    }

    /**
     * PostScript that copies Ghostscript's own CMYK profile to the file named by {@code -sOutPath}.
     * Ghostscript keeps its profiles in a folder on Linux and inside the program on Windows; its
     * {@code ICCProfilesDir} names either. Must run with {@code -dNOSAFER}, which is why it reads
     * no input but the profile.
     */
    public static final String COPY_CMYK_PROFILE =
            """
            /in currentuserparams /ICCProfilesDir get (default_cmyk.icc) concatstrings (r) file def
            /out OutPath (w) file def
            /buf 65536 string def
            { in buf readstring exch out exch writestring not { exit } if } loop
            out closefile in closefile
            """;

    /** A PostScript string literal: backslashes and parentheses escaped. */
    static String psString(String value) {
        StringBuilder out = new StringBuilder(value.length() + 2).append('(');
        for (char c : value.toCharArray()) {
            if (c == '\\' || c == '(' || c == ')') out.append('\\');
            out.append(c);
        }
        return out.append(')').toString();
    }

    private static String forwardSlashes(Path path) {
        return path.toAbsolutePath().toString().replace('\\', '/');
    }

    /** A Ghostscript release, compared by major and minor number. */
    public record GhostscriptVersion(int major, int minor) {

        private static final Pattern VERSION = Pattern.compile("(\\d+)\\.(\\d+)");

        /** Reads {@code gs --version} output such as {@code 10.05.1}; empty when none is found. */
        public static Optional<GhostscriptVersion> parse(String text) {
            if (text == null) return Optional.empty();
            Matcher match = VERSION.matcher(text);
            if (!match.find()) return Optional.empty();
            return Optional.of(
                    new GhostscriptVersion(
                            Integer.parseInt(match.group(1)), Integer.parseInt(match.group(2))));
        }

        public boolean atLeast(GhostscriptVersion other) {
            return major != other.major ? major > other.major : minor >= other.minor;
        }

        @Override
        public String toString() {
            return major + "." + String.format(Locale.ROOT, "%02d", minor);
        }
    }
}
