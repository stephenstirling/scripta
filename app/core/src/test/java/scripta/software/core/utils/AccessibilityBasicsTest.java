package scripta.software.core.utils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayOutputStream;
import java.util.List;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDMetadata;
import org.apache.xmpbox.XMPMetadata;
import org.apache.xmpbox.schema.DublinCoreSchema;
import org.apache.xmpbox.schema.PDFAIdentificationSchema;
import org.apache.xmpbox.xml.DomXmpParser;
import org.apache.xmpbox.xml.XmpSerializer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class AccessibilityBasicsTest {

    private static PDDocument documentWithPages(int pages) {
        PDDocument document = new PDDocument();
        for (int i = 0; i < pages; i++) {
            document.addPage(new PDPage());
        }
        return document;
    }

    /** Saves and reloads, so the checks see what a downloaded file would contain. */
    private static PDDocument roundTrip(PDDocument document) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        document.save(out);
        document.close();
        return Loader.loadPDF(out.toByteArray());
    }

    private static XMPMetadata xmpOf(PDDocument document) throws Exception {
        PDMetadata metadata = document.getDocumentCatalog().getMetadata();
        assertThat(metadata).isNotNull();
        DomXmpParser parser = new DomXmpParser();
        parser.setStrictParsing(false);
        return parser.parse(metadata.createInputStream());
    }

    @Test
    void appliesEveryFixAndTheyStickAfterSaving() throws Exception {
        PDDocument document = documentWithPages(3);

        List<String> changed =
                AccessibilityBasics.apply(document, "en-US", "Quarterly report", true, true);

        assertThat(changed).containsExactlyInAnyOrder("title", "language", "showTitle", "tabOrder");
        try (PDDocument reloaded = roundTrip(document)) {
            assertThat(reloaded.getDocumentCatalog().getLanguage()).isEqualTo("en-US");
            assertThat(reloaded.getDocumentInformation().getTitle()).isEqualTo("Quarterly report");
            assertThat(xmpOf(reloaded).getDublinCoreSchema().getTitle())
                    .isEqualTo("Quarterly report");

            COSDictionary preferences =
                    reloaded.getDocumentCatalog()
                            .getCOSObject()
                            .getCOSDictionary(COSName.getPDFName("ViewerPreferences"));
            assertThat(preferences).isNotNull();
            assertThat(preferences.getBoolean(COSName.getPDFName("DisplayDocTitle"), false))
                    .isTrue();
            for (PDPage page : reloaded.getPages()) {
                assertThat(page.getCOSObject().getNameAsString(COSName.getPDFName("Tabs")))
                        .isEqualTo("S");
            }
        }
    }

    @Test
    void doesNothingTheSecondTime() throws Exception {
        PDDocument document = documentWithPages(2);
        AccessibilityBasics.apply(document, "fr", "Rapport", true, true);

        try (PDDocument reloaded = roundTrip(document)) {
            assertThat(AccessibilityBasics.apply(reloaded, "fr", "Rapport", true, true)).isEmpty();
        }
    }

    @Test
    void leavesWhatWasNotAskedFor() throws Exception {
        PDDocument document = documentWithPages(1);
        document.getDocumentInformation().setTitle("Keep me");
        document.getDocumentCatalog().setLanguage("de");

        List<String> changed = AccessibilityBasics.apply(document, " ", "  ", false, false);

        assertThat(changed).isEmpty();
        assertThat(document.getDocumentInformation().getTitle()).isEqualTo("Keep me");
        assertThat(document.getDocumentCatalog().getLanguage()).isEqualTo("de");
        assertThat(document.getDocumentCatalog().getMetadata()).isNull();
        document.close();
    }

    @Test
    void keepsOtherViewerPreferences() throws Exception {
        PDDocument document = documentWithPages(1);
        COSDictionary preferences = new COSDictionary();
        preferences.setBoolean(COSName.getPDFName("HideToolbar"), true);
        document.getDocumentCatalog()
                .getCOSObject()
                .setItem(COSName.getPDFName("ViewerPreferences"), preferences);

        List<String> changed = AccessibilityBasics.apply(document, null, null, true, false);

        assertThat(changed).containsExactly("showTitle");
        assertThat(preferences.getBoolean(COSName.getPDFName("HideToolbar"), false)).isTrue();
        assertThat(preferences.getBoolean(COSName.getPDFName("DisplayDocTitle"), false)).isTrue();
        document.close();
    }

    @Test
    void keepsWhatAnExistingXmpPacketDeclares() throws Exception {
        PDDocument document = documentWithPages(1);
        XMPMetadata xmp = XMPMetadata.createXMPMetadata();
        PDFAIdentificationSchema identification = xmp.createAndAddPDFAIdentificationSchema();
        identification.setPart(2);
        identification.setConformance("B");
        xmp.createAndAddDublinCoreSchema().setTitle("Old title");
        ByteArrayOutputStream packet = new ByteArrayOutputStream();
        new XmpSerializer().serialize(xmp, packet, true);
        PDMetadata metadata = new PDMetadata(document);
        metadata.importXMPMetadata(packet.toByteArray());
        document.getDocumentCatalog().setMetadata(metadata);

        AccessibilityBasics.apply(document, null, "New title", false, false);

        try (PDDocument reloaded = roundTrip(document)) {
            XMPMetadata after = xmpOf(reloaded);
            DublinCoreSchema dublinCore = after.getDublinCoreSchema();
            assertThat(dublinCore.getTitle()).isEqualTo("New title");
            PDFAIdentificationSchema kept =
                    (PDFAIdentificationSchema) after.getSchema(PDFAIdentificationSchema.class);
            assertThat(kept).isNotNull();
            assertThat(kept.getPart()).isEqualTo(2);
            assertThat(kept.getConformance()).isEqualTo("B");
        }
    }

    @Test
    void anUnreadableXmpPacketStopsTheTitleButNotTheOtherFixes() throws Exception {
        PDDocument document = documentWithPages(1);
        PDMetadata broken = new PDMetadata(document);
        broken.importXMPMetadata("this is not xmp".getBytes());
        document.getDocumentCatalog().setMetadata(broken);

        assertThatThrownBy(() -> AccessibilityBasics.apply(document, "en", "A title", true, true))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("XMP");
        // Nothing was changed by the refused request.
        assertThat(document.getDocumentInformation().getTitle()).isNull();
        assertThat(document.getDocumentCatalog().getLanguage()).isNull();

        // Without a title there is nothing to keep in step, so the rest goes through.
        assertThat(AccessibilityBasics.apply(document, "en", null, true, true))
                .containsExactlyInAnyOrder("language", "showTitle", "tabOrder");
        document.close();
    }

    @ParameterizedTest
    @ValueSource(strings = {"en", "en-US", "zh-Hans-CN", "fil", " fr-CA "})
    void acceptsLanguageTags(String tag) throws Exception {
        try (PDDocument document = documentWithPages(1)) {
            assertThat(AccessibilityBasics.apply(document, tag, null, false, false))
                    .containsExactly("language");
            assertThat(document.getDocumentCatalog().getLanguage()).isEqualTo(tag.trim());
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"english", "e", "en_US", "en-", "12", "en US", "en-US-x-toolongsubtag"})
    void rejectsThingsThatAreNotLanguageTags(String tag) throws Exception {
        try (PDDocument document = documentWithPages(1)) {
            assertThatThrownBy(() -> AccessibilityBasics.apply(document, tag, "Title", true, true))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining(tag.trim());
            // A refused request changes nothing, the title included.
            assertThat(document.getDocumentInformation().getTitle()).isNull();
        }
    }
}
