package scripta.software.core.utils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.junit.jupiter.api.Test;

import scripta.software.core.utils.PageLabelEditor.Range;
import scripta.software.core.utils.PageLabelEditor.Style;

class PageLabelEditorTest {

    private static PDDocument document(int pages) {
        PDDocument document = new PDDocument();
        for (int i = 0; i < pages; i++) {
            document.addPage(new PDPage());
        }
        return document;
    }

    private static List<String> savedAndReloadedLabels(PDDocument document) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        document.save(out);
        try (PDDocument reloaded = Loader.loadPDF(out.toByteArray())) {
            return PageLabelEditor.labels(reloaded);
        }
    }

    @Test
    void frontMatterInRomanThenArabic() throws IOException {
        try (PDDocument document = document(6)) {
            PageLabelEditor.apply(
                    document,
                    List.of(
                            new Range(1, Style.LOWER_ROMAN, "", 1),
                            new Range(4, Style.DECIMAL, "", 1)));

            assertThat(savedAndReloadedLabels(document))
                    .containsExactly("i", "ii", "iii", "1", "2", "3");
        }
    }

    @Test
    void prefixesAndStartValues() throws IOException {
        try (PDDocument document = document(4)) {
            PageLabelEditor.apply(
                    document,
                    List.of(
                            new Range(1, Style.DECIMAL, "A-", 1),
                            new Range(3, Style.DECIMAL, "B-", 10)));

            assertThat(savedAndReloadedLabels(document))
                    .containsExactly("A-1", "A-2", "B-10", "B-11");
        }
    }

    @Test
    void letterAndUpperRomanStyles() throws IOException {
        try (PDDocument document = document(4)) {
            PageLabelEditor.apply(
                    document,
                    List.of(
                            new Range(1, Style.UPPER_LETTERS, "", 1),
                            new Range(3, Style.UPPER_ROMAN, "", 1)));

            assertThat(savedAndReloadedLabels(document)).containsExactly("A", "B", "I", "II");
        }
    }

    @Test
    void aFirstRangeThatStartsLaterKeepsTheEarlierPagesDecimal() throws IOException {
        try (PDDocument document = document(5)) {
            PageLabelEditor.apply(document, List.of(new Range(3, Style.LOWER_ROMAN, "", 1)));

            assertThat(savedAndReloadedLabels(document))
                    .containsExactly("1", "2", "i", "ii", "iii");
        }
    }

    @Test
    void rangesAreAppliedInPageOrderWhateverOrderTheyArriveIn() throws IOException {
        try (PDDocument document = document(4)) {
            PageLabelEditor.apply(
                    document,
                    List.of(
                            new Range(3, Style.DECIMAL, "", 1),
                            new Range(1, Style.LOWER_ROMAN, "", 1)));

            assertThat(savedAndReloadedLabels(document)).containsExactly("i", "ii", "1", "2");
        }
    }

    @Test
    void applyReplacesExistingLabels() throws IOException {
        try (PDDocument document = document(3)) {
            PageLabelEditor.apply(document, List.of(new Range(1, Style.UPPER_ROMAN, "", 1)));
            PageLabelEditor.apply(document, List.of(new Range(1, Style.DECIMAL, "P", 1)));

            assertThat(savedAndReloadedLabels(document)).containsExactly("P1", "P2", "P3");
        }
    }

    @Test
    void clearRemovesLabelsSoPagesAreNumberedByPosition() throws IOException {
        try (PDDocument document = document(3)) {
            PageLabelEditor.apply(document, List.of(new Range(1, Style.LOWER_ROMAN, "", 1)));
            PageLabelEditor.clear(document);

            assertThat(document.getDocumentCatalog().getPageLabels()).isNull();
            assertThat(savedAndReloadedLabels(document)).containsExactly("1", "2", "3");
        }
    }

    @Test
    void invalidRangesAreRefused() throws IOException {
        try (PDDocument document = document(3)) {
            assertThatThrownBy(
                            () ->
                                    PageLabelEditor.apply(
                                            document,
                                            List.of(new Range(4, Style.DECIMAL, "", 1))))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(
                            () ->
                                    PageLabelEditor.apply(
                                            document,
                                            List.of(new Range(0, Style.DECIMAL, "", 1))))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(
                            () ->
                                    PageLabelEditor.apply(
                                            document,
                                            List.of(
                                                    new Range(2, Style.DECIMAL, "", 1),
                                                    new Range(2, Style.LOWER_ROMAN, "", 1))))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(
                            () ->
                                    PageLabelEditor.apply(
                                            document,
                                            List.of(new Range(1, Style.DECIMAL, "", 0))))
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void parsesTheRequestJson() {
        List<Range> ranges =
                PageLabelEditor.parseRanges(
                        "[{\"startPage\":1,\"style\":\"lower_roman\"},"
                                + "{\"startPage\":5,\"prefix\":\"A-\",\"startValue\":3}]");

        assertThat(ranges)
                .containsExactly(
                        new Range(1, Style.LOWER_ROMAN, "", 1),
                        new Range(5, Style.DECIMAL, "A-", 3));
    }

    @Test
    void badRequestJsonIsRefused() {
        assertThatThrownBy(() -> PageLabelEditor.parseRanges(null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PageLabelEditor.parseRanges("[]"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PageLabelEditor.parseRanges("not json"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PageLabelEditor.parseRanges("[{\"style\":\"DECIMAL\"}]"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(
                        () ->
                                PageLabelEditor.parseRanges(
                                        "[{\"startPage\":1,\"style\":\"WINGDINGS\"}]"))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
