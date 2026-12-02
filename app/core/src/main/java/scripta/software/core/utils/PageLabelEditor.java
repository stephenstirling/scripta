package scripta.software.core.utils;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.common.PDPageLabelRange;
import org.apache.pdfbox.pdmodel.common.PDPageLabels;

import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

import scripta.software.common.util.ExceptionUtils;

/**
 * Writes and reads the page labels of a PDF: the "i, ii, iii, 1, 2, 3" numbering a viewer shows
 * next to a page, which is separate from the page's position in the file.
 *
 * <p>A label range starts at a page and runs until the next range starts. Setting labels replaces
 * every existing range. ISO 32000-1 §12.4.2 wants a label for the first page, so {@link
 * #apply} adds a plain decimal range there when the first range starts later.
 */
public final class PageLabelEditor {

    private static final JsonMapper JSON =
            JsonMapper.builder()
                    .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                    .build();

    private PageLabelEditor() {}

    /** The numbering styles of ISO 32000-1 Table 159, plus labels made of the prefix alone. */
    public enum Style {
        DECIMAL(PDPageLabelRange.STYLE_DECIMAL),
        UPPER_ROMAN(PDPageLabelRange.STYLE_ROMAN_UPPER),
        LOWER_ROMAN(PDPageLabelRange.STYLE_ROMAN_LOWER),
        UPPER_LETTERS(PDPageLabelRange.STYLE_LETTERS_UPPER),
        LOWER_LETTERS(PDPageLabelRange.STYLE_LETTERS_LOWER),
        NONE(null);

        private final String pdfName;

        Style(String pdfName) {
            this.pdfName = pdfName;
        }

        String pdfName() {
            return pdfName;
        }

        public static Style parse(String value) {
            if (value == null || value.isBlank()) {
                return DECIMAL;
            }
            try {
                return valueOf(value.trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.pageLabels.style", "Unknown numbering style: {0}", value);
            }
        }
    }

    /**
     * One range of labels.
     *
     * @param startPage first page of the range, counting from 1
     * @param style how the number is written
     * @param prefix text before the number, for example {@code "A-"}; may be empty
     * @param startValue the number the first page of the range shows; at least 1
     */
    public record Range(int startPage, Style style, String prefix, int startValue) {}

    /** The shape of one range in the request's JSON, before it is checked. */
    record RangeJson(Integer startPage, String style, String prefix, Integer startValue) {}

    /** Reads the {@code ranges} request field: a JSON array of range objects. */
    public static List<Range> parseRanges(String json) {
        if (json == null || json.isBlank()) {
            throw ExceptionUtils.createIllegalArgumentException(
                    "error.pageLabels.noRanges", "Add at least one label range");
        }
        RangeJson[] parsed;
        try {
            parsed = JSON.readValue(json, RangeJson[].class);
        } catch (RuntimeException e) {
            throw ExceptionUtils.createIllegalArgumentException(
                    "error.pageLabels.badRanges", "The label ranges could not be read");
        }
        if (parsed == null || parsed.length == 0) {
            throw ExceptionUtils.createIllegalArgumentException(
                    "error.pageLabels.noRanges", "Add at least one label range");
        }
        List<Range> ranges = new ArrayList<>();
        for (RangeJson item : parsed) {
            if (item == null || item.startPage() == null) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.pageLabels.badRanges", "The label ranges could not be read");
            }
            ranges.add(
                    new Range(
                            item.startPage(),
                            Style.parse(item.style()),
                            item.prefix() == null ? "" : item.prefix(),
                            item.startValue() == null ? 1 : item.startValue()));
        }
        return ranges;
    }

    /**
     * Replaces the document's page labels with {@code ranges}.
     *
     * @throws IllegalArgumentException when a range starts before page 1 or after the last page,
     *     two ranges start on the same page, or a start value is below 1
     */
    public static void apply(PDDocument document, List<Range> ranges) throws IOException {
        int pageCount = document.getNumberOfPages();
        List<Range> sorted = new ArrayList<>(ranges);
        sorted.sort(Comparator.comparingInt(Range::startPage));

        int previous = 0;
        for (Range range : sorted) {
            if (range.startPage() < 1 || range.startPage() > pageCount) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.pageLabels.pageOutOfRange",
                        "A range starts at page {0}, but the document has {1} pages",
                        range.startPage(),
                        pageCount);
            }
            if (range.startPage() == previous) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.pageLabels.duplicateStart",
                        "Two ranges start at page {0}",
                        range.startPage());
            }
            if (range.startValue() < 1) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.pageLabels.startValue", "Numbers start at 1 or higher");
            }
            previous = range.startPage();
        }

        PDPageLabels labels = new PDPageLabels(document);
        if (sorted.get(0).startPage() > 1) {
            labels.setLabelItem(0, decimalFrom(1));
        }
        for (Range range : sorted) {
            PDPageLabelRange item = new PDPageLabelRange();
            item.setStyle(range.style().pdfName());
            item.setStart(range.startValue());
            if (!range.prefix().isEmpty()) {
                item.setPrefix(range.prefix());
            }
            labels.setLabelItem(range.startPage() - 1, item);
        }
        document.getDocumentCatalog().setPageLabels(labels);
    }

    /** Removes all page labels, so a viewer falls back to the page's position. */
    public static void clear(PDDocument document) {
        document.getDocumentCatalog().getCOSObject().removeItem(COSName.PAGE_LABELS);
    }

    /** The label of every page, in page order, as a viewer would show it. */
    public static List<String> labels(PDDocument document) throws IOException {
        PDPageLabels labels = document.getDocumentCatalog().getPageLabels();
        if (labels == null) {
            List<String> plain = new ArrayList<>();
            for (int i = 1; i <= document.getNumberOfPages(); i++) {
                plain.add(String.valueOf(i));
            }
            return plain;
        }
        return List.of(labels.getLabelsByPageIndices());
    }

    private static PDPageLabelRange decimalFrom(int start) {
        PDPageLabelRange range = new PDPageLabelRange();
        range.setStyle(PDPageLabelRange.STYLE_DECIMAL);
        range.setStart(start);
        return range;
    }
}
