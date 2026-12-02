package scripta.software.core.service;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentCatalog;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.documentinterchange.logicalstructure.PDStructureElement;
import org.apache.pdfbox.pdmodel.documentinterchange.logicalstructure.PDStructureTreeRoot;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Service;
import org.verapdf.core.EncryptedPdfException;
import org.verapdf.core.ModelParsingException;
import org.verapdf.core.ValidationException;
import org.verapdf.pdfa.flavours.PDFAFlavour;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

import scripta.software.common.util.ExceptionUtils;
import scripta.software.core.model.api.security.AccessibilityReport;
import scripta.software.core.model.api.security.AccessibilityReport.Check;
import scripta.software.core.model.api.security.AccessibilityReport.Status;
import scripta.software.core.model.api.security.PDFVerificationResult;

/**
 * Checks a PDF for accessibility, whether or not it claims to be accessible. The PDF/UA rules come
 * from veraPDF; the quick checks (title, language, tags, figures without descriptions, and so on)
 * read the file directly so that the most common problems are named in plain words.
 *
 * <p>This is a check, not a certification: reading order, colour contrast and whether a
 * description actually describes the figure need a person. The report says so.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class AccessibilityReportService {

    static final int MAX_RULES = 50;
    static final int MAX_SAMPLE_LOCATIONS = 3;
    static final int BOOKMARK_PAGE_THRESHOLD = 20;
    static final int TEXT_SAMPLE_PAGES = 5;

    /** Stops a hostile structure tree (very deep, or with cycles) from running away. */
    private static final int MAX_TREE_DEPTH = 200;

    private static final int MAX_TREE_ELEMENTS = 200_000;

    private static final List<String> MANUAL_CHECKS =
            List.of(
                    "Reading order follows how a person would read the page.",
                    "Alternative descriptions say what each figure shows, not just that it exists.",
                    "Text and background have enough colour contrast.",
                    "Table headers and lists are marked up as headers and lists.",
                    "Parts in another language are marked with their language.");

    private final VeraPDFService veraPDFService;

    /**
     * @param profile {@code ua1} (the default) or {@code ua2}
     */
    public AccessibilityReport report(byte[] pdfBytes, String profile)
            throws IOException, EncryptedPdfException {
        PDFAFlavour flavour = flavourFor(profile);
        AccessibilityReport report = new AccessibilityReport();
        report.setProfile(flavour == PDFAFlavour.PDFUA_2 ? "ua2" : "ua1");
        report.setStandardName(flavour == PDFAFlavour.PDFUA_2 ? "PDF/UA-2" : "PDF/UA-1");
        report.setManualChecks(MANUAL_CHECKS);

        try (PDDocument document = Loader.loadPDF(pdfBytes)) {
            inspect(document, report);
        }

        try {
            applyValidation(report, veraPDFService.validateAgainst(pdfBytes, flavour));
        } catch (ValidationException | ModelParsingException e) {
            log.warn("PDF/UA rules could not be run: {}", e.getMessage());
            report.setCompliant(false);
            report.setValidationError(e.getMessage());
        }

        finish(report);
        return report;
    }

    static PDFAFlavour flavourFor(String profile) {
        String value = profile == null || profile.isBlank() ? "ua1" : profile.trim();
        return switch (value.toLowerCase(Locale.ROOT)) {
            case "ua1" -> PDFAFlavour.PDFUA_1;
            case "ua2" -> PDFAFlavour.PDFUA_2;
            default ->
                    throw ExceptionUtils.createIllegalArgumentException(
                            "error.accessibility.profile",
                            "Unknown profile ''{0}''. Use ua1 or ua2.",
                            value);
        };
    }

    /** The quick checks, read straight from the document. */
    static void inspect(PDDocument document, AccessibilityReport report) {
        PDDocumentCatalog catalog = document.getDocumentCatalog();
        COSDictionary catalogDictionary = catalog.getCOSObject();
        int pages = document.getNumberOfPages();
        report.setPageCount(pages);
        List<Check> checks = report.getChecks();

        AccessPermission permission = document.getCurrentAccessPermission();
        checks.add(
                verdict(
                        "accessPermission",
                        "Screen readers may read the file",
                        permission.canExtractForAccessibility(),
                        "The file's security settings stop assistive technology from extracting"
                                + " its text."));

        String title = document.getDocumentInformation().getTitle();
        checks.add(
                verdict(
                        "title",
                        "Document has a title",
                        title != null && !title.isBlank(),
                        "Set a title so assistive technology can announce the document."));

        COSDictionary preferences =
                catalogDictionary.getCOSDictionary(COSName.getPDFName("ViewerPreferences"));
        boolean showsTitle =
                preferences != null
                        && preferences.getBoolean(COSName.getPDFName("DisplayDocTitle"), false);
        checks.add(
                verdict(
                        "displayTitle",
                        "Window shows the document title",
                        showsTitle,
                        "Turn on \"show document title\" so the title, not the file name, is"
                                + " shown."));

        String language = catalog.getLanguage();
        checks.add(
                verdict(
                        "language",
                        "Document language is set",
                        language != null && !language.isBlank(),
                        "Set the language so screen readers use the right pronunciation."));

        COSDictionary markInfo = catalogDictionary.getCOSDictionary(COSName.getPDFName("MarkInfo"));
        boolean marked =
                markInfo != null && markInfo.getBoolean(COSName.getPDFName("Marked"), false);
        PDStructureTreeRoot root = catalog.getStructureTreeRoot();
        boolean hasStructure = root != null && !root.getKids().isEmpty();
        boolean tagged = marked && hasStructure;
        report.setTagged(tagged);
        checks.add(
                verdict(
                        "tagged",
                        "Document is tagged",
                        tagged,
                        hasStructure
                                ? "The file has tags but is not marked as tagged."
                                : "The file has no tags, so a screen reader cannot tell headings,"
                                        + " lists, tables or reading order."));

        checks.add(figureCheck(document, root, tagged, report));
        checks.add(textCheck(document, pages));
        checks.add(bookmarkCheck(catalog, pages));
    }

    private static Check bookmarkCheck(PDDocumentCatalog catalog, int pages) {
        String id = "bookmarks";
        String title = "Long document has bookmarks";
        var outline = catalog.getDocumentOutline();
        boolean hasBookmarks = outline != null && outline.getFirstChild() != null;
        if (pages > BOOKMARK_PAGE_THRESHOLD && !hasBookmarks) {
            return check(
                    id,
                    title,
                    Status.WARNING,
                    "With " + pages + " pages, bookmarks make it much easier to navigate.");
        }
        return check(id, title, Status.PASSED, null);
    }

    /** A check that passed, or failed with {@code failureDetail}. */
    private static Check verdict(String id, String title, boolean passed, String failureDetail) {
        return check(
                id, title, passed ? Status.PASSED : Status.FAILED, passed ? null : failureDetail);
    }

    private static Check figureCheck(
            PDDocument document,
            PDStructureTreeRoot root,
            boolean tagged,
            AccessibilityReport report) {
        String id = "figures";
        String title = "Figures have alternative descriptions";
        if (!tagged) {
            return check(
                    id, title, Status.SKIPPED, "Not checked because the document is not tagged.");
        }
        Map<COSDictionary, Integer> pageIndexes = new IdentityHashMap<>();
        int index = 0;
        for (PDPage page : document.getPages()) {
            pageIndexes.put(page.getCOSObject(), index++);
        }
        FigureTally tally = new FigureTally(pageIndexes);
        walk(root.getKids(), null, 0, tally);

        report.setFigureCount(tally.figures);
        report.setFiguresNeedingDescription(tally.needingDescription);
        int missing = tally.needingDescription.size();
        return missing == 0
                ? check(id, title, Status.PASSED, tally.figures + " figure(s) checked.")
                : check(
                        id,
                        title,
                        Status.FAILED,
                        missing + " of " + tally.figures + " figure(s) have no description.");
    }

    private static final class FigureTally {
        final Map<COSDictionary, Integer> pageIndexes;
        final Map<Integer, Integer> perPage = new LinkedHashMap<>();
        final List<AccessibilityReport.Figure> needingDescription = new ArrayList<>();
        int figures;
        int visited;

        FigureTally(Map<COSDictionary, Integer> pageIndexes) {
            this.pageIndexes = pageIndexes;
        }
    }

    private static void walk(
            List<Object> kids, PDPage inheritedPage, int depth, FigureTally tally) {
        if (kids == null || depth > MAX_TREE_DEPTH) {
            return;
        }
        for (Object kid : kids) {
            if (++tally.visited > MAX_TREE_ELEMENTS) {
                return;
            }
            if (!(kid instanceof PDStructureElement element)) {
                continue;
            }
            PDPage page = element.getPage() != null ? element.getPage() : inheritedPage;
            if ("Figure".equals(element.getStandardStructureType())) {
                tally.figures++;
                boolean described =
                        !isBlank(element.getAlternateDescription())
                                || !isBlank(element.getActualText());
                if (!described) {
                    Integer pageIndex =
                            page == null ? null : tally.pageIndexes.get(page.getCOSObject());
                    int pageKey = pageIndex == null ? -1 : pageIndex;
                    int ordinal = tally.perPage.merge(pageKey, 1, Integer::sum) - 1;
                    tally.needingDescription.add(
                            new AccessibilityReport.Figure(
                                    (pageKey < 0 ? "?" : String.valueOf(pageKey)) + ":" + ordinal,
                                    pageKey + 1));
                }
            }
            walk(element.getKids(), page, depth + 1, tally);
        }
    }

    private static Check textCheck(PDDocument document, int pages) {
        String id = "text";
        String title = "Pages have real text";
        if (pages == 0) {
            return check(id, title, Status.SKIPPED, null);
        }
        int sampled = Math.min(pages, TEXT_SAMPLE_PAGES);
        try {
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setStartPage(1);
            stripper.setEndPage(sampled);
            if (stripper.getText(document).isBlank()) {
                return check(
                        id,
                        title,
                        Status.WARNING,
                        "No selectable text on the first "
                                + sampled
                                + " page(s). This looks like a scan: run OCR so the text can be"
                                + " read.");
            }
            return check(id, title, Status.PASSED, null);
        } catch (IOException | RuntimeException e) {
            return check(id, title, Status.SKIPPED, "The text could not be read.");
        }
    }

    private static void applyValidation(AccessibilityReport report, PDFVerificationResult result) {
        report.setCompliant(result.isCompliant());
        report.setTotalFailures(result.getTotalFailures());

        Map<String, AccessibilityReport.RuleFailure> byRule = new LinkedHashMap<>();
        for (PDFVerificationResult.ValidationIssue issue : result.getFailures()) {
            String key =
                    issue.getRuleId() != null
                            ? issue.getRuleId()
                            : String.valueOf(issue.getMessage());
            AccessibilityReport.RuleFailure group =
                    byRule.computeIfAbsent(
                            key,
                            k ->
                                    new AccessibilityReport.RuleFailure(
                                            issue.getRuleId(),
                                            issue.getSpecification(),
                                            issue.getClause(),
                                            issue.getTestNumber(),
                                            issue.getMessage(),
                                            0,
                                            new ArrayList<>()));
            group.setOccurrences(group.getOccurrences() + 1);
            String location = issue.getLocation();
            if (location != null
                    && !"Unknown".equals(location)
                    && group.getSampleLocations().size() < MAX_SAMPLE_LOCATIONS) {
                group.getSampleLocations().add(location);
            }
        }
        report.setFailedRuleCount(byRule.size());
        report.setRuleFailures(
                byRule.values().stream()
                        .sorted(
                                Comparator.comparingInt(
                                                AccessibilityReport.RuleFailure::getOccurrences)
                                        .reversed())
                        .limit(MAX_RULES)
                        .toList());
    }

    private static void finish(AccessibilityReport report) {
        long failedChecks =
                report.getChecks().stream().filter(c -> c.getStatus() == Status.FAILED).count();
        report.setPassed(report.isCompliant() && failedChecks == 0);
        if (report.getValidationError() != null) {
            report.setSummary(
                    "The "
                            + report.getStandardName()
                            + " rules could not be run on this file, so only the quick checks"
                            + " apply: "
                            + failedChecks
                            + " failed.");
        } else if (report.isPassed()) {
            report.setSummary(
                    "No problems found against "
                            + report.getStandardName()
                            + ". Automatic checks can't judge reading order, contrast or whether"
                            + " descriptions make sense, so review those by hand.");
        } else {
            report.setSummary(
                    report.getStandardName()
                            + ": "
                            + report.getFailedRuleCount()
                            + " rule(s) failed ("
                            + report.getTotalFailures()
                            + " occurrences) and "
                            + failedChecks
                            + " quick check(s) failed.");
        }
    }

    private static Check check(String id, String title, Status status, String detail) {
        return new Check(id, title, status, detail);
    }

    private static boolean isBlank(String text) {
        return text == null || text.isBlank();
    }
}
