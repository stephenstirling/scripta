package scripta.software.core.controller.api.misc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.util.List;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionURI;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import scripta.software.common.service.CustomPDFDocumentFactory;
import scripta.software.common.util.TempFile;
import scripta.software.common.util.TempFileManager;
import scripta.software.core.model.api.misc.EditLinksRequest;

@ExtendWith(MockitoExtension.class)
class EditLinksControllerTest {

    @Mock private CustomPDFDocumentFactory pdfDocumentFactory;
    @Mock private TempFileManager tempFileManager;

    @InjectMocks private EditLinksController controller;

    @BeforeEach
    void setUp() throws Exception {
        lenient()
                .when(tempFileManager.createManagedTempFile(anyString()))
                .thenAnswer(
                        inv -> {
                            File f =
                                    Files.createTempFile("links-test", inv.<String>getArgument(0))
                                            .toFile();
                            f.deleteOnExit();
                            TempFile tf = mock(TempFile.class);
                            lenient().when(tf.getFile()).thenReturn(f);
                            lenient().when(tf.getPath()).thenReturn(f.toPath());
                            return tf;
                        });
        lenient()
                .when(pdfDocumentFactory.load(any(MultipartFile.class)))
                .thenAnswer(inv -> Loader.loadPDF(inv.<MultipartFile>getArgument(0).getBytes()));
    }

    private static MockMultipartFile pdf(int pages) throws IOException {
        try (PDDocument doc = new PDDocument()) {
            for (int i = 0; i < pages; i++) {
                doc.addPage(new PDPage());
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            doc.save(out);
            return new MockMultipartFile(
                    "fileInput", "book.pdf", MediaType.APPLICATION_PDF_VALUE, out.toByteArray());
        }
    }

    private static EditLinksRequest request(MockMultipartFile file) {
        EditLinksRequest request = new EditLinksRequest();
        request.setFileInput(file);
        return request;
    }

    private static List<String> urlsOf(ResponseEntity<Resource> response, int pageIndex)
            throws IOException {
        try (InputStream in = response.getBody().getInputStream();
                PDDocument doc = Loader.loadPDF(in.readAllBytes())) {
            return doc.getPage(pageIndex).getAnnotations().stream()
                    .filter(PDAnnotationLink.class::isInstance)
                    .map(a -> ((PDActionURI) ((PDAnnotationLink) a).getAction()).getURI())
                    .toList();
        }
    }

    private static final String ONE_LINK =
            "[{\"page\":1,\"x\":72,\"y\":72,\"width\":200,\"height\":18,"
                    + "\"url\":\"http://old.example/a\"}]";

    @Test
    @DisplayName("adds a link, then rewrites its address in a second pass")
    void addsAndRewrites() throws Exception {
        EditLinksRequest add = request(pdf(2));
        add.setNewLinks(ONE_LINK);
        ResponseEntity<Resource> added = controller.editLinks(add);
        assertThat(urlsOf(added, 0)).containsExactly("http://old.example/a");
        assertThat(added.getHeaders().getContentDisposition().getFilename())
                .isEqualTo("book_links.pdf");

        EditLinksRequest rewrite =
                request(
                        new MockMultipartFile(
                                "fileInput",
                                "book.pdf",
                                MediaType.APPLICATION_PDF_VALUE,
                                added.getBody().getInputStream().readAllBytes()));
        rewrite.setReplaceFrom("http://old.example");
        rewrite.setReplaceTo("https://new.example");
        assertThat(urlsOf(controller.editLinks(rewrite), 0))
                .containsExactly("https://new.example/a");
    }

    @Test
    @DisplayName("removing and adding in one request applies the removal first")
    void removesBeforeAdding() throws Exception {
        EditLinksRequest request = request(pdf(1));
        request.setRemoveAll(true);
        request.setNewLinks(ONE_LINK);

        assertThat(urlsOf(controller.editLinks(request), 0))
                .containsExactly("http://old.example/a");
    }

    @Test
    @DisplayName("refuses a request that asks for no change")
    void refusesNoChange() {
        assertThatThrownBy(() -> controller.editLinks(request(pdf(1))))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("refuses a page list that is outside the document")
    void refusesPagesOutsideDocument() throws Exception {
        EditLinksRequest request = request(pdf(2));
        request.setRemoveOnPages("5");

        assertThatThrownBy(() -> controller.editLinks(request))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
