package scripta.software.core.utils;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.interactive.action.PDAction;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionURI;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotation;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDBorderStyleDictionary;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageFitDestination;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;

import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

import scripta.software.common.util.ExceptionUtils;

/**
 * Edits the clickable links of a PDF: removes them, rewrites their web addresses, adds new ones and
 * turns printed web addresses into links.
 *
 * <p>A link is a Link annotation (ISO 32000-1 §12.5.6.5) whose action is either a web address (URI
 * action) or a jump to a page (GoTo action or a destination). Only links are touched; every other
 * annotation is left as it is.
 *
 * <p>Positions in {@link NewLink} are in points (1/72 inch) measured from the top-left corner of
 * the page's visible area, because that is how people read a page; they are converted to PDF's
 * bottom-left origin here.
 */
public final class LinkEditor {

    private static final JsonMapper JSON =
            JsonMapper.builder()
                    .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                    .build();

    /** Matches a printed web address; trailing punctuation is trimmed afterwards. */
    private static final Pattern PRINTED_URL =
            Pattern.compile("(?i)\\b(?:https?://|www\\.)[^\\s<>\"']+");

    private static final String TRAILING_PUNCTUATION = ".,;:!?)]}";

    private LinkEditor() {}

    /**
     * A link to add.
     *
     * @param page page the link sits on, counting from 1
     * @param x distance in points from the left edge of the page
     * @param y distance in points from the top edge of the page
     * @param width width in points; above 0
     * @param height height in points; above 0
     * @param url web address to open; exclusive with {@code targetPage}
     * @param targetPage page to jump to, counting from 1; exclusive with {@code url}
     */
    public record NewLink(
            int page,
            float x,
            float y,
            float width,
            float height,
            String url,
            Integer targetPage) {}

    /** The shape of one new link in the request's JSON, before it is checked. */
    record NewLinkJson(
            Integer page,
            Float x,
            Float y,
            Float width,
            Float height,
            String url,
            Integer targetPage) {}

    /** What an edit did, so the caller can tell whether it changed anything. */
    public record Result(int removed, int rewritten, int added, int autoLinked) {

        public boolean changedAnything() {
            return removed + rewritten + added + autoLinked > 0;
        }
    }

    /** Reads the {@code newLinks} request field: a JSON array of link objects. */
    public static List<NewLink> parseNewLinks(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        NewLinkJson[] parsed;
        try {
            parsed = JSON.readValue(json, NewLinkJson[].class);
        } catch (RuntimeException e) {
            throw ExceptionUtils.createIllegalArgumentException(
                    "error.editLinks.badNewLinks", "The new links could not be read");
        }
        List<NewLink> links = new ArrayList<>();
        if (parsed == null) {
            return links;
        }
        for (NewLinkJson item : parsed) {
            if (item == null
                    || item.page() == null
                    || item.x() == null
                    || item.y() == null
                    || item.width() == null
                    || item.height() == null) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.editLinks.badNewLinks", "The new links could not be read");
            }
            links.add(
                    new NewLink(
                            item.page(),
                            item.x(),
                            item.y(),
                            item.width(),
                            item.height(),
                            item.url() == null ? null : item.url().trim(),
                            item.targetPage()));
        }
        return links;
    }

    /**
     * Reads a page selection such as {@code 1,3,5-9} or {@code all}.
     *
     * @return the selected pages counting from 1, in order; empty for a blank selection
     * @throws IllegalArgumentException when a part is not a number or range, or a page is outside
     *     the document
     */
    public static Set<Integer> parsePages(String selection, int pageCount) {
        Set<Integer> pages = new TreeSet<>();
        if (selection == null || selection.isBlank()) {
            return pages;
        }
        for (String part : selection.split(",")) {
            String token = part.trim();
            if (token.isEmpty()) {
                continue;
            }
            if (token.equalsIgnoreCase("all")) {
                for (int page = 1; page <= pageCount; page++) {
                    pages.add(page);
                }
                continue;
            }
            try {
                int dash = token.indexOf('-');
                int from = Integer.parseInt(dash < 0 ? token : token.substring(0, dash).trim());
                int to = dash < 0 ? from : Integer.parseInt(token.substring(dash + 1).trim());
                if (from < 1 || to < from || to > pageCount) {
                    throw ExceptionUtils.createIllegalArgumentException(
                            "error.editLinks.pageOutOfRange",
                            "Page {0} is outside this document ({1} pages)",
                            token,
                            pageCount);
                }
                for (int page = from; page <= to; page++) {
                    pages.add(page);
                }
            } catch (NumberFormatException e) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.editLinks.badPages",
                        "Pages must look like 1,3,5-9 or all, not {0}",
                        token);
            }
        }
        return pages;
    }

    /**
     * Removes links. Nothing is removed when no rule is given.
     *
     * @param removeAll remove every link
     * @param pages pages to clear of links; empty for none
     * @param urlContains remove links whose web address contains this text, ignoring case; blank
     *     for none
     * @return how many links were removed
     */
    public static int removeLinks(
            PDDocument document, boolean removeAll, Set<Integer> pages, String urlContains)
            throws IOException {
        String needle =
                urlContains == null || urlContains.isBlank()
                        ? null
                        : urlContains.trim().toLowerCase(Locale.ROOT);
        int removed = 0;
        for (int index = 0; index < document.getNumberOfPages(); index++) {
            PDPage page = document.getPage(index);
            boolean wholePage = removeAll || pages.contains(index + 1);
            List<PDAnnotation> kept = new ArrayList<>();
            boolean dropped = false;
            for (PDAnnotation annotation : page.getAnnotations()) {
                if (annotation instanceof PDAnnotationLink link
                        && (wholePage || (needle != null && urlMatches(link, needle)))) {
                    dropped = true;
                    removed++;
                } else {
                    kept.add(annotation);
                }
            }
            if (dropped) {
                page.setAnnotations(kept);
            }
        }
        return removed;
    }

    /**
     * Replaces text inside the web address of every link that opens one.
     *
     * @param from text to find, case-sensitive; blank does nothing
     * @param to replacement; may be empty
     * @return how many links changed
     */
    public static int rewriteUrls(PDDocument document, String from, String to) throws IOException {
        if (from == null || from.isEmpty()) {
            return 0;
        }
        String replacement = to == null ? "" : to;
        int rewritten = 0;
        for (PDPage page : document.getPages()) {
            for (PDAnnotation annotation : page.getAnnotations()) {
                if (annotation instanceof PDAnnotationLink link
                        && link.getAction() instanceof PDActionURI uri
                        && uri.getURI() != null
                        && uri.getURI().contains(from)) {
                    uri.setURI(uri.getURI().replace(from, replacement));
                    rewritten++;
                }
            }
        }
        return rewritten;
    }

    /**
     * Adds links.
     *
     * @throws IllegalArgumentException when a link is off the document, empty, or has neither or
     *     both of a web address and a target page
     */
    public static int addLinks(PDDocument document, List<NewLink> links) throws IOException {
        int pageCount = document.getNumberOfPages();
        for (NewLink link : links) {
            if (link.page() < 1 || link.page() > pageCount) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.editLinks.linkPageOutOfRange",
                        "A new link is on page {0}, but the document has {1} pages",
                        link.page(),
                        pageCount);
            }
            if (link.width() <= 0 || link.height() <= 0) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.editLinks.emptyLinkArea",
                        "A new link on page {0} needs a width and height above 0",
                        link.page());
            }
            boolean hasUrl = link.url() != null && !link.url().isBlank();
            if (hasUrl == (link.targetPage() != null)) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.editLinks.linkTarget",
                        "A new link on page {0} needs either a web address or a target page",
                        link.page());
            }
            if (link.targetPage() != null
                    && (link.targetPage() < 1 || link.targetPage() > pageCount)) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.editLinks.targetPageOutOfRange",
                        "A link jumps to page {0}, but the document has {1} pages",
                        link.targetPage(),
                        pageCount);
            }
        }
        for (NewLink link : links) {
            PDPage page = document.getPage(link.page() - 1);
            PDRectangle area = topLeftToPdf(page.getCropBox(), link);
            if (link.url() != null && !link.url().isBlank()) {
                appendUriLink(page, area, normaliseUrl(link.url()));
            } else {
                appendPageLink(document, page, area, link.targetPage() - 1);
            }
        }
        return links.size();
    }

    /**
     * Adds a link over every printed web address that is not already clickable. Addresses starting
     * {@code www.} get {@code https://} in front.
     *
     * @param pages pages to search; empty means every page. Rotated pages are skipped: the text
     *     coordinates would need turning, and a link in the wrong place is worse than none.
     * @return how many links were added
     */
    public static int linkPrintedUrls(PDDocument document, Set<Integer> pages) throws IOException {
        int added = 0;
        for (int index = 0; index < document.getNumberOfPages(); index++) {
            if (!pages.isEmpty() && !pages.contains(index + 1)) {
                continue;
            }
            PDPage page = document.getPage(index);
            if (page.getRotation() != 0) {
                continue;
            }
            PrintedUrlFinder finder = new PrintedUrlFinder();
            finder.setStartPage(index + 1);
            finder.setEndPage(index + 1);
            finder.getText(document);

            List<PDRectangle> existing = new ArrayList<>();
            for (PDAnnotation annotation : page.getAnnotations()) {
                if (annotation instanceof PDAnnotationLink link) {
                    existing.add(link.getRectangle());
                }
            }
            for (PrintedUrl found : finder.found) {
                PDRectangle area = toPdfRectangle(page.getCropBox(), found);
                if (existing.stream().noneMatch(rect -> overlaps(rect, area))) {
                    appendUriLink(page, area, normaliseUrl(found.url()));
                    existing.add(area);
                    added++;
                }
            }
        }
        return added;
    }

    /** One printed address with its box in points from the top-left of the page. */
    private record PrintedUrl(String url, float x, float y, float width, float height) {}

    private static boolean urlMatches(PDAnnotationLink link, String lowerCaseNeedle) {
        try {
            PDAction action = link.getAction();
            return action instanceof PDActionURI uri
                    && uri.getURI() != null
                    && uri.getURI().toLowerCase(Locale.ROOT).contains(lowerCaseNeedle);
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static String normaliseUrl(String url) {
        String trimmed = url.trim();
        return trimmed.regionMatches(true, 0, "www.", 0, 4) ? "https://" + trimmed : trimmed;
    }

    private static PDRectangle topLeftToPdf(PDRectangle box, NewLink link) {
        float left = box.getLowerLeftX() + link.x();
        float top = box.getUpperRightY() - link.y();
        return new PDRectangle(left, top - link.height(), link.width(), link.height());
    }

    private static PDRectangle toPdfRectangle(PDRectangle box, PrintedUrl url) {
        float left = box.getLowerLeftX() + url.x();
        float top = box.getUpperRightY() - url.y();
        return new PDRectangle(left, top - url.height(), url.width(), url.height());
    }

    private static boolean overlaps(PDRectangle a, PDRectangle b) {
        return a != null
                && b != null
                && a.getLowerLeftX() < b.getUpperRightX()
                && b.getLowerLeftX() < a.getUpperRightX()
                && a.getLowerLeftY() < b.getUpperRightY()
                && b.getLowerLeftY() < a.getUpperRightY();
    }

    /** A page without annotations hands out a detached list, so the new list is set back. */
    private static void append(PDPage page, PDAnnotation annotation) throws IOException {
        List<PDAnnotation> annotations = new ArrayList<>(page.getAnnotations());
        annotations.add(annotation);
        page.setAnnotations(annotations);
    }

    private static PDAnnotationLink newInvisibleLink(PDRectangle area) {
        PDAnnotationLink link = new PDAnnotationLink();
        link.setRectangle(area);
        PDBorderStyleDictionary border = new PDBorderStyleDictionary();
        border.setWidth(0);
        link.setBorderStyle(border);
        return link;
    }

    private static void appendUriLink(PDPage page, PDRectangle area, String url)
            throws IOException {
        PDAnnotationLink link = newInvisibleLink(area);
        PDActionURI action = new PDActionURI();
        action.setURI(url);
        link.setAction(action);
        append(page, link);
    }

    private static void appendPageLink(
            PDDocument document, PDPage page, PDRectangle area, int targetIndex)
            throws IOException {
        PDAnnotationLink link = newInvisibleLink(area);
        PDPageFitDestination destination = new PDPageFitDestination();
        destination.setPage(document.getPage(targetIndex));
        link.setDestination(destination);
        append(page, link);
    }

    /** Collects the printed web addresses of one page with the box each one covers. */
    private static final class PrintedUrlFinder extends PDFTextStripper {

        private final List<PrintedUrl> found = new ArrayList<>();

        PrintedUrlFinder() throws IOException {
            super();
        }

        @Override
        protected void writeString(String text, List<TextPosition> positions) {
            // Ligatures and similar can make a character map to several glyphs, which breaks the
            // character-to-position match; such lines are skipped rather than mis-placed.
            if (text.length() != positions.size()) {
                return;
            }
            Matcher matcher = PRINTED_URL.matcher(text);
            while (matcher.find()) {
                int end = matcher.end();
                while (end > matcher.start()
                        && TRAILING_PUNCTUATION.indexOf(text.charAt(end - 1)) >= 0) {
                    end--;
                }
                if (end - matcher.start() < 4) {
                    continue;
                }
                float left = Float.MAX_VALUE;
                float right = 0;
                float top = Float.MAX_VALUE;
                float bottom = 0;
                for (int i = matcher.start(); i < end; i++) {
                    TextPosition position = positions.get(i);
                    left = Math.min(left, position.getXDirAdj());
                    right = Math.max(right, position.getXDirAdj() + position.getWidthDirAdj());
                    top = Math.min(top, position.getYDirAdj() - position.getHeightDir());
                    bottom = Math.max(bottom, position.getYDirAdj());
                }
                found.add(
                        new PrintedUrl(
                                text.substring(matcher.start(), end),
                                left,
                                top,
                                right - left,
                                bottom - top));
            }
        }
    }
}
