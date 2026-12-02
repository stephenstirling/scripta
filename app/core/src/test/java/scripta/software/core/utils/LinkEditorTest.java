package scripta.software.core.utils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.util.List;
import java.util.Set;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionURI;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotation;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationText;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class LinkEditorTest {

    private static PDDocument documentWithPages(int pages) {
        PDDocument document = new PDDocument();
        for (int i = 0; i < pages; i++) {
            document.addPage(new PDPage(PDRectangle.A4));
        }
        return document;
    }

    private static void addUriLink(PDPage page, String url) throws IOException {
        PDAnnotationLink link = new PDAnnotationLink();
        link.setRectangle(new PDRectangle(50, 50, 100, 20));
        PDActionURI action = new PDActionURI();
        action.setURI(url);
        link.setAction(action);
        List<PDAnnotation> annotations = new java.util.ArrayList<>(page.getAnnotations());
        annotations.add(link);
        page.setAnnotations(annotations);
    }

    private static List<String> urlsOn(PDPage page) throws IOException {
        return page.getAnnotations().stream()
                .filter(PDAnnotationLink.class::isInstance)
                .map(a -> ((PDAnnotationLink) a).getAction())
                .filter(PDActionURI.class::isInstance)
                .map(a -> ((PDActionURI) a).getURI())
                .toList();
    }

    private static long linkCount(PDPage page) throws IOException {
        return page.getAnnotations().stream().filter(PDAnnotationLink.class::isInstance).count();
    }

    @Test
    @DisplayName("removeAll deletes every link and leaves other annotations")
    void removeAllKeepsOtherAnnotations() throws Exception {
        try (PDDocument document = documentWithPages(2)) {
            addUriLink(document.getPage(0), "https://a.example");
            addUriLink(document.getPage(1), "https://b.example");
            List<PDAnnotation> annotations =
                    new java.util.ArrayList<>(document.getPage(0).getAnnotations());
            annotations.add(new PDAnnotationText());
            document.getPage(0).setAnnotations(annotations);

            int removed = LinkEditor.removeLinks(document, true, Set.of(), null);

            assertThat(removed).isEqualTo(2);
            assertThat(linkCount(document.getPage(0))).isZero();
            assertThat(linkCount(document.getPage(1))).isZero();
            assertThat(document.getPage(0).getAnnotations()).hasSize(1);
        }
    }

    @Test
    @DisplayName("removeLinks on chosen pages leaves the other pages alone")
    void removeOnPages() throws Exception {
        try (PDDocument document = documentWithPages(3)) {
            for (PDPage page : document.getPages()) {
                addUriLink(page, "https://a.example");
            }

            int removed = LinkEditor.removeLinks(document, false, Set.of(1, 3), null);

            assertThat(removed).isEqualTo(2);
            assertThat(linkCount(document.getPage(0))).isZero();
            assertThat(linkCount(document.getPage(1))).isEqualTo(1);
            assertThat(linkCount(document.getPage(2))).isZero();
        }
    }

    @Test
    @DisplayName("removeLinks by address ignores case and keeps other links")
    void removeByAddress() throws Exception {
        try (PDDocument document = documentWithPages(1)) {
            addUriLink(document.getPage(0), "https://Tracker.example/x");
            addUriLink(document.getPage(0), "https://keep.example");

            int removed = LinkEditor.removeLinks(document, false, Set.of(), "tracker.EXAMPLE");

            assertThat(removed).isEqualTo(1);
            assertThat(urlsOn(document.getPage(0))).containsExactly("https://keep.example");
        }
    }

    @Test
    @DisplayName("removeLinks with no rule removes nothing")
    void removeNothingWithoutRule() throws Exception {
        try (PDDocument document = documentWithPages(1)) {
            addUriLink(document.getPage(0), "https://a.example");

            assertThat(LinkEditor.removeLinks(document, false, Set.of(), " ")).isZero();
            assertThat(linkCount(document.getPage(0))).isEqualTo(1);
        }
    }

    @Test
    @DisplayName("rewriteUrls replaces text in matching addresses only")
    void rewritesUrls() throws Exception {
        try (PDDocument document = documentWithPages(1)) {
            addUriLink(document.getPage(0), "http://old.example/a");
            addUriLink(document.getPage(0), "https://other.example/b");

            int rewritten =
                    LinkEditor.rewriteUrls(document, "http://old.example", "https://new.example");

            assertThat(rewritten).isEqualTo(1);
            assertThat(urlsOn(document.getPage(0)))
                    .containsExactly("https://new.example/a", "https://other.example/b");
        }
    }

    @Test
    @DisplayName("rewriteUrls with an empty find text does nothing")
    void rewriteNeedsFindText() throws Exception {
        try (PDDocument document = documentWithPages(1)) {
            addUriLink(document.getPage(0), "http://old.example/a");

            assertThat(LinkEditor.rewriteUrls(document, "", "x")).isZero();
            assertThat(urlsOn(document.getPage(0))).containsExactly("http://old.example/a");
        }
    }

    @Test
    @DisplayName("addLinks puts a web link where measured from the top-left of the page")
    void addsWebLinkFromTopLeft() throws Exception {
        try (PDDocument document = documentWithPages(1)) {
            LinkEditor.addLinks(
                    document,
                    List.of(
                            new LinkEditor.NewLink(
                                    1, 72, 100, 200, 18, "https://example.com", null)));

            PDAnnotationLink link =
                    (PDAnnotationLink) document.getPage(0).getAnnotations().get(0);
            PDRectangle area = link.getRectangle();
            float pageHeight = PDRectangle.A4.getHeight();
            assertThat(area.getLowerLeftX()).isEqualTo(72f);
            assertThat(area.getUpperRightY()).isEqualTo(pageHeight - 100f);
            assertThat(area.getWidth()).isEqualTo(200f);
            assertThat(area.getHeight()).isEqualTo(18f);
            assertThat(((PDActionURI) link.getAction()).getURI()).isEqualTo("https://example.com");
        }
    }

    @Test
    @DisplayName("addLinks adds https:// to an address starting www.")
    void addsSchemeToWww() throws Exception {
        try (PDDocument document = documentWithPages(1)) {
            LinkEditor.addLinks(
                    document,
                    List.of(new LinkEditor.NewLink(1, 10, 10, 50, 10, "www.example.com", null)));

            assertThat(urlsOn(document.getPage(0))).containsExactly("https://www.example.com");
        }
    }

    @Test
    @DisplayName("addLinks can jump to another page")
    void addsPageLink() throws Exception {
        try (PDDocument document = documentWithPages(3)) {
            LinkEditor.addLinks(
                    document, List.of(new LinkEditor.NewLink(1, 10, 10, 50, 10, null, 3)));

            PDAnnotationLink link =
                    (PDAnnotationLink) document.getPage(0).getAnnotations().get(0);
            assertThat(link.getDestination()).isNotNull();
            var destination =
                    (org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination
                                    .PDPageDestination)
                            link.getDestination();
            assertThat(document.getPages().indexOf(destination.getPage())).isEqualTo(2);
        }
    }

    private static void assertRefused(PDDocument document, LinkEditor.NewLink link) {
        assertThatThrownBy(() -> LinkEditor.addLinks(document, List.of(link)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("addLinks refuses links that are off the document or have no clear target")
    void addLinksValidation() throws Exception {
        try (PDDocument document = documentWithPages(2)) {
            String site = "https://a.example";
            assertRefused(document, new LinkEditor.NewLink(3, 1, 1, 10, 10, site, null));
            assertRefused(document, new LinkEditor.NewLink(1, 1, 1, 0, 10, site, null));
            assertRefused(document, new LinkEditor.NewLink(1, 1, 1, 10, 10, null, null));
            assertRefused(document, new LinkEditor.NewLink(1, 1, 1, 10, 10, site, 2));
            assertRefused(document, new LinkEditor.NewLink(1, 1, 1, 10, 10, null, 9));
            assertThat(linkCount(document.getPage(0))).isZero();
        }
    }

    @Test
    @DisplayName("parseNewLinks reads the JSON and rejects a link missing its position")
    void parsesNewLinks() {
        List<LinkEditor.NewLink> links =
                LinkEditor.parseNewLinks(
                        "[{\"page\":2,\"x\":1,\"y\":2,\"width\":30,\"height\":4,"
                                + "\"url\":\" https://a.example \"}]");
        assertThat(links).hasSize(1);
        assertThat(links.get(0).url()).isEqualTo("https://a.example");
        assertThat(links.get(0).page()).isEqualTo(2);

        assertThat(LinkEditor.parseNewLinks(null)).isEmpty();
        assertThatThrownBy(() -> LinkEditor.parseNewLinks("[{\"page\":1}]"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> LinkEditor.parseNewLinks("not json"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("parsePages reads lists, ranges and all, and refuses bad input")
    void parsesPages() {
        assertThat(LinkEditor.parsePages("1,3,5-6", 6)).containsExactly(1, 3, 5, 6);
        assertThat(LinkEditor.parsePages("ALL", 3)).containsExactly(1, 2, 3);
        assertThat(LinkEditor.parsePages(" ", 3)).isEmpty();
        assertThat(LinkEditor.parsePages(null, 3)).isEmpty();
        assertThatThrownBy(() -> LinkEditor.parsePages("4", 3))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> LinkEditor.parsePages("0", 3))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> LinkEditor.parsePages("3-1", 3))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> LinkEditor.parsePages("a", 3))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private static PDDocument documentWithText(String text) throws IOException {
        PDDocument document = documentWithPages(1);
        try (PDPageContentStream content = new PDPageContentStream(document, document.getPage(0))) {
            content.beginText();
            content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
            content.newLineAtOffset(72, 700);
            content.showText(text);
            content.endText();
        }
        return document;
    }

    @Test
    @DisplayName("linkPrintedUrls links a printed address and places it over the text")
    void linksPrintedUrl() throws Exception {
        try (PDDocument document = documentWithText("Visit www.example.com, then stop.")) {
            int added = LinkEditor.linkPrintedUrls(document, Set.of());

            assertThat(added).isEqualTo(1);
            assertThat(urlsOn(document.getPage(0))).containsExactly("https://www.example.com");
            PDRectangle area =
                    ((PDAnnotationLink) document.getPage(0).getAnnotations().get(0)).getRectangle();
            assertThat(area.getLowerLeftX()).isGreaterThan(72f);
            assertThat(area.getLowerLeftY()).isBetween(690f, 705f);
            assertThat(area.getWidth()).isBetween(60f, 110f);
        }
    }

    @Test
    @DisplayName("linkPrintedUrls leaves an address that is already a link")
    void skipsAddressAlreadyLinked() throws Exception {
        try (PDDocument document = documentWithText("See https://example.com/page now")) {
            assertThat(LinkEditor.linkPrintedUrls(document, Set.of())).isEqualTo(1);
            assertThat(LinkEditor.linkPrintedUrls(document, Set.of())).isZero();
            assertThat(linkCount(document.getPage(0))).isEqualTo(1);
        }
    }

    @Test
    @DisplayName("linkPrintedUrls only searches the chosen pages")
    void searchesChosenPagesOnly() throws Exception {
        try (PDDocument document = documentWithText("Go to https://example.com")) {
            assertThat(LinkEditor.linkPrintedUrls(document, Set.of(2))).isZero();
            assertThat(linkCount(document.getPage(0))).isZero();
        }
    }

    @Test
    @DisplayName("linkPrintedUrls skips rotated pages rather than misplace the link")
    void skipsRotatedPages() throws Exception {
        try (PDDocument document = documentWithText("Go to https://example.com")) {
            document.getPage(0).setRotation(90);

            assertThat(LinkEditor.linkPrintedUrls(document, Set.of())).isZero();
        }
    }
}
