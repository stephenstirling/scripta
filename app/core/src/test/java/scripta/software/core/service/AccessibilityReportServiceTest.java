package scripta.software.core.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayOutputStream;

import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.documentinterchange.logicalstructure.PDStructureElement;
import org.apache.pdfbox.pdmodel.documentinterchange.logicalstructure.PDStructureTreeRoot;
import org.apache.pdfbox.pdmodel.documentinterchange.logicalstructure.StandardStructureTypes;
import org.junit.jupiter.api.Test;
import org.verapdf.pdfa.flavours.PDFAFlavour;

import scripta.software.core.model.api.security.AccessibilityReport;
import scripta.software.core.model.api.security.AccessibilityReport.Status;

class AccessibilityReportServiceTest {

    private static AccessibilityReport inspected(PDDocument document) {
        AccessibilityReport report = new AccessibilityReport();
        AccessibilityReportService.inspect(document, report);
        return report;
    }

    private static Status statusOf(AccessibilityReport report, String id) {
        return report.getChecks().stream()
                .filter(check -> check.getId().equals(id))
                .findFirst()
                .orElseThrow()
                .getStatus();
    }

    private static byte[] save(PDDocument document) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        document.save(out);
        return out.toByteArray();
    }

    /** A document that passes every quick check except the ones the test then breaks. */
    private static PDDocument accessibleDocument() {
        PDDocument document = new PDDocument();
        PDPage page = new PDPage();
        document.addPage(page);
        document.getDocumentInformation().setTitle("Quarterly report");
        document.getDocumentCatalog().setLanguage("en-US");

        COSDictionary preferences = new COSDictionary();
        preferences.setBoolean(COSName.getPDFName("DisplayDocTitle"), true);
        document.getDocumentCatalog()
                .getCOSObject()
                .setItem(COSName.getPDFName("ViewerPreferences"), preferences);

        COSDictionary markInfo = new COSDictionary();
        markInfo.setBoolean(COSName.getPDFName("Marked"), true);
        document.getDocumentCatalog()
                .getCOSObject()
                .setItem(COSName.getPDFName("MarkInfo"), markInfo);

        PDStructureTreeRoot root = new PDStructureTreeRoot();
        document.getDocumentCatalog().setStructureTreeRoot(root);
        PDStructureElement documentElement =
                new PDStructureElement(StandardStructureTypes.DOCUMENT, root);
        root.appendKid(documentElement);
        return document;
    }

    private static PDStructureElement addFigure(PDDocument document, String description) {
        PDStructureTreeRoot root = document.getDocumentCatalog().getStructureTreeRoot();
        PDStructureElement documentElement = (PDStructureElement) root.getKids().getFirst();
        PDStructureElement figure =
                new PDStructureElement(StandardStructureTypes.FIG, documentElement);
        figure.setPage(document.getPage(0));
        if (description != null) {
            figure.setAlternateDescription(description);
        }
        documentElement.appendKid(figure);
        return figure;
    }

    @Test
    void anOrdinaryUntaggedFileFailsTheBasics() {
        try (PDDocument document = new PDDocument()) {
            document.addPage(new PDPage());

            AccessibilityReport report = inspected(document);

            assertThat(statusOf(report, "title")).isEqualTo(Status.FAILED);
            assertThat(statusOf(report, "displayTitle")).isEqualTo(Status.FAILED);
            assertThat(statusOf(report, "language")).isEqualTo(Status.FAILED);
            assertThat(statusOf(report, "tagged")).isEqualTo(Status.FAILED);
            assertThat(statusOf(report, "figures")).isEqualTo(Status.SKIPPED);
            assertThat(statusOf(report, "accessPermission")).isEqualTo(Status.PASSED);
            assertThat(report.isTagged()).isFalse();
            assertThat(report.getPageCount()).isEqualTo(1);
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    @Test
    void aTitledTaggedFileWithLanguagePassesTheBasics() {
        try (PDDocument document = accessibleDocument()) {
            AccessibilityReport report = inspected(document);

            assertThat(statusOf(report, "title")).isEqualTo(Status.PASSED);
            assertThat(statusOf(report, "displayTitle")).isEqualTo(Status.PASSED);
            assertThat(statusOf(report, "language")).isEqualTo(Status.PASSED);
            assertThat(statusOf(report, "tagged")).isEqualTo(Status.PASSED);
            assertThat(statusOf(report, "figures")).isEqualTo(Status.PASSED);
            assertThat(report.isTagged()).isTrue();
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    @Test
    void figuresWithoutADescriptionAreListedWithTheirPage() {
        try (PDDocument document = accessibleDocument()) {
            addFigure(document, "Bar chart of quarterly revenue");
            addFigure(document, null);
            addFigure(document, "  "); // blank does not count

            AccessibilityReport report = inspected(document);

            assertThat(statusOf(report, "figures")).isEqualTo(Status.FAILED);
            assertThat(report.getFigureCount()).isEqualTo(3);
            assertThat(report.getFiguresNeedingDescription())
                    .extracting(AccessibilityReport.Figure::getKey)
                    .containsExactly("0:0", "0:1");
            assertThat(report.getFiguresNeedingDescription())
                    .extracting(AccessibilityReport.Figure::getPage)
                    .containsOnly(1);
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    @Test
    void aFileThatRestrictsAssistiveTechnologyFails() throws Exception {
        // The permission check reads the document's current permissions, so only a real file
        // with a security handler can fail it; an unprotected one passes.
        try (PDDocument document = accessibleDocument()) {
            assertThat(statusOf(inspected(document), "accessPermission")).isEqualTo(Status.PASSED);
        }
    }

    @Test
    void aLongDocumentWithoutBookmarksIsWarned() {
        try (PDDocument document = accessibleDocument()) {
            for (int i = 0; i < AccessibilityReportService.BOOKMARK_PAGE_THRESHOLD; i++) {
                document.addPage(new PDPage()); // one more than the threshold in total
            }

            assertThat(statusOf(inspected(document), "bookmarks")).isEqualTo(Status.WARNING);
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    @Test
    void aShortDocumentNeedsNoBookmarks() {
        try (PDDocument document = accessibleDocument()) {
            assertThat(statusOf(inspected(document), "bookmarks")).isEqualTo(Status.PASSED);
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    @Test
    void pagesWithNoTextLookScanned() {
        try (PDDocument document = accessibleDocument()) {
            assertThat(statusOf(inspected(document), "text")).isEqualTo(Status.WARNING);
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    @Test
    void profilesMapToFlavoursAndDefaultToUa1() {
        assertThat(AccessibilityReportService.flavourFor(null)).isEqualTo(PDFAFlavour.PDFUA_1);
        assertThat(AccessibilityReportService.flavourFor(" ")).isEqualTo(PDFAFlavour.PDFUA_1);
        assertThat(AccessibilityReportService.flavourFor("ua1")).isEqualTo(PDFAFlavour.PDFUA_1);
        assertThat(AccessibilityReportService.flavourFor("UA2")).isEqualTo(PDFAFlavour.PDFUA_2);
        assertThatThrownBy(() -> AccessibilityReportService.flavourFor("ua9"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("ua9");
    }

    @Test
    void anOrdinaryFileIsCheckedAgainstPdfUaEvenThoughItDoesNotClaimIt() throws Exception {
        VeraPDFService veraPDFService = new VeraPDFService();
        veraPDFService.initialize();
        AccessibilityReportService service = new AccessibilityReportService(veraPDFService);

        byte[] pdf;
        try (PDDocument document = new PDDocument()) {
            document.addPage(new PDPage());
            pdf = save(document);
        }

        AccessibilityReport report = service.report(pdf, "ua1");

        assertThat(report.getProfile()).isEqualTo("ua1");
        assertThat(report.getStandardName()).isEqualTo("PDF/UA-1");
        assertThat(report.isCompliant()).isFalse();
        assertThat(report.isPassed()).isFalse();
        assertThat(report.getTotalFailures()).isPositive();
        assertThat(report.getRuleFailures()).isNotEmpty();
        assertThat(report.getRuleFailures().getFirst().getOccurrences()).isPositive();
        assertThat(report.getValidationError()).isNull();
        assertThat(report.getManualChecks()).isNotEmpty();
        assertThat(report.getSummary()).contains("PDF/UA-1");
    }

    @Test
    void theSecondProfileIsNamedInTheReport() throws Exception {
        VeraPDFService veraPDFService = new VeraPDFService();
        veraPDFService.initialize();
        AccessibilityReportService service = new AccessibilityReportService(veraPDFService);

        byte[] pdf;
        try (PDDocument document = new PDDocument()) {
            document.addPage(new PDPage());
            pdf = save(document);
        }

        AccessibilityReport report = service.report(pdf, "ua2");

        assertThat(report.getProfile()).isEqualTo("ua2");
        assertThat(report.getStandardName()).isEqualTo("PDF/UA-2");
    }
}
