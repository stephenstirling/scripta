package scripta.software.core.utils;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentCatalog;
import org.apache.pdfbox.pdmodel.PDDocumentInformation;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDMetadata;
import org.apache.xmpbox.XMPMetadata;
import org.apache.xmpbox.schema.DublinCoreSchema;
import org.apache.xmpbox.type.BadFieldValueException;
import org.apache.xmpbox.xml.DomXmpParser;
import org.apache.xmpbox.xml.XmpSerializer;

import scripta.software.common.util.ExceptionUtils;

/**
 * The accessibility fixes that need no judgement about the content: a document language, a title,
 * "show the title", and a tab order that follows the structure. They clear some of the most
 * common checker failures but do not make a file accessible by themselves: tags, reading order and
 * descriptions for figures still need a person.
 *
 * <p>Nothing here claims conformance. In particular it never marks a file as tagged or as
 * PDF/UA.
 */
public final class AccessibilityBasics {

    /** A BCP 47 language tag: a language, then optional subtags such as script and region. */
    private static final Pattern LANGUAGE_TAG =
            Pattern.compile("[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*");

    private static final COSName VIEWER_PREFERENCES = COSName.getPDFName("ViewerPreferences");
    private static final COSName DISPLAY_DOC_TITLE = COSName.getPDFName("DisplayDocTitle");
    private static final COSName TABS = COSName.getPDFName("Tabs");
    private static final String TABS_STRUCTURE_ORDER = "S";

    private AccessibilityBasics() {}

    /**
     * Applies the requested fixes.
     *
     * @param language a BCP 47 tag, or blank to leave the language alone
     * @param title the title, or blank to leave it alone
     * @return the fixes that changed something: any of {@code language}, {@code title}, {@code
     *     showTitle} and {@code tabOrder}; empty when the file already had everything
     * @throws IllegalArgumentException when the language is not a valid tag, or the title is
     *     requested but the file's XMP metadata cannot be read, so it can't be kept in step
     */
    public static List<String> apply(
            PDDocument document, String language, String title, boolean showTitle, boolean tabOrder)
            throws IOException {
        // Check first, so a bad request changes nothing.
        String languageTag = language == null ? "" : language.trim();
        if (!languageTag.isEmpty() && !LANGUAGE_TAG.matcher(languageTag).matches()) {
            throw ExceptionUtils.createIllegalArgumentException(
                    "error.accessibility.language",
                    "''{0}'' is not a language tag. Use a BCP 47 tag such as en-US or fr.",
                    languageTag);
        }
        String newTitle = title == null ? "" : title.trim();

        List<String> changed = new ArrayList<>();
        PDDocumentCatalog catalog = document.getDocumentCatalog();

        if (!newTitle.isEmpty() && setTitle(document, newTitle)) {
            changed.add("title");
        }
        if (!languageTag.isEmpty() && !languageTag.equals(catalog.getLanguage())) {
            catalog.setLanguage(languageTag);
            changed.add("language");
        }
        if (showTitle && setShowTitle(catalog)) {
            changed.add("showTitle");
        }
        if (tabOrder && setTabOrder(document)) {
            changed.add("tabOrder");
        }
        return changed;
    }

    /**
     * Sets the title in the document information and in the XMP metadata. PDF/UA wants the XMP
     * title, and for PDF/A-1 the two must agree, so a title in only one place is not enough. The
     * rest of an existing XMP packet, such as a PDF/A identification, is kept.
     */
    private static boolean setTitle(PDDocument document, String title) throws IOException {
        PDDocumentInformation information = document.getDocumentInformation();
        XMPMetadata xmp = readXmp(document);
        DublinCoreSchema dublinCore = xmp.getDublinCoreSchema();
        if (dublinCore == null) {
            dublinCore = xmp.createAndAddDublinCoreSchema();
        }
        boolean unchanged;
        try {
            unchanged =
                    title.equals(information.getTitle()) && title.equals(dublinCore.getTitle());
        } catch (BadFieldValueException e) {
            throw xmpError(e);
        }
        if (unchanged) {
            return false;
        }

        dublinCore.setTitle(title);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try {
            new XmpSerializer().serialize(xmp, out, true);
        } catch (Exception e) {
            throw xmpError(e);
        }
        PDMetadata metadata = new PDMetadata(document);
        metadata.importXMPMetadata(out.toByteArray());
        document.getDocumentCatalog().setMetadata(metadata);
        information.setTitle(title);
        return true;
    }

    /** The document's XMP, or an empty one when it has none. */
    private static XMPMetadata readXmp(PDDocument document) {
        PDMetadata existing = document.getDocumentCatalog().getMetadata();
        if (existing == null) {
            return XMPMetadata.createXMPMetadata();
        }
        try (InputStream in = existing.createInputStream()) {
            DomXmpParser parser = new DomXmpParser();
            parser.setStrictParsing(false);
            return parser.parse(in);
        } catch (Exception e) {
            // Replacing XMP we can't read could drop what it declares (such as PDF/A), so stop.
            throw xmpError(e);
        }
    }

    private static IllegalArgumentException xmpError(Exception cause) {
        IllegalArgumentException error =
                ExceptionUtils.createIllegalArgumentException(
                        "error.accessibility.xmp",
                        "The XMP metadata in this file could not be updated, so the title was not"
                                + " changed. Leave the title empty to apply the other fixes.");
        error.initCause(cause);
        return error;
    }

    private static boolean setShowTitle(PDDocumentCatalog catalog) {
        COSDictionary catalogDictionary = catalog.getCOSObject();
        COSDictionary preferences = catalogDictionary.getCOSDictionary(VIEWER_PREFERENCES);
        if (preferences == null) {
            preferences = new COSDictionary();
            catalogDictionary.setItem(VIEWER_PREFERENCES, preferences);
        }
        if (preferences.getBoolean(DISPLAY_DOC_TITLE, false)) {
            return false;
        }
        preferences.setBoolean(DISPLAY_DOC_TITLE, true);
        return true;
    }

    private static boolean setTabOrder(PDDocument document) {
        boolean changed = false;
        for (PDPage page : document.getPages()) {
            COSDictionary dictionary = page.getCOSObject();
            if (!TABS_STRUCTURE_ORDER.equals(dictionary.getNameAsString(TABS))) {
                dictionary.setName(TABS, TABS_STRUCTURE_ORDER);
                changed = true;
            }
        }
        return changed;
    }
}
