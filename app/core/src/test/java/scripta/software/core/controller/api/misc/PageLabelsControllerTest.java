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
import scripta.software.core.model.api.misc.PageLabelsRequest;
import scripta.software.core.utils.PageLabelEditor;

@ExtendWith(MockitoExtension.class)
class PageLabelsControllerTest {

    @Mock private CustomPDFDocumentFactory pdfDocumentFactory;
    @Mock private TempFileManager tempFileManager;

    @InjectMocks private PageLabelsController controller;

    @BeforeEach
    void setUp() throws Exception {
        lenient()
                .when(tempFileManager.createManagedTempFile(anyString()))
                .thenAnswer(
                        inv -> {
                            File f =
                                    Files.createTempFile("labels-test", inv.<String>getArgument(0))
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

    private static PageLabelsRequest request(MockMultipartFile file, String ranges) {
        PageLabelsRequest request = new PageLabelsRequest();
        request.setFileInput(file);
        request.setRanges(ranges);
        return request;
    }

    private static List<String> labelsOf(ResponseEntity<Resource> response) throws IOException {
        try (InputStream in = response.getBody().getInputStream();
                PDDocument doc = Loader.loadPDF(in.readAllBytes())) {
            return PageLabelEditor.labels(doc);
        }
    }

    @Test
    @DisplayName("sets the labels from the request ranges")
    void setsLabels() throws Exception {
        ResponseEntity<Resource> response =
                controller.pageLabels(
                        request(
                                pdf(4),
                                "[{\"startPage\":1,\"style\":\"LOWER_ROMAN\"},"
                                        + "{\"startPage\":3,\"style\":\"DECIMAL\"}]"));

        assertThat(labelsOf(response)).containsExactly("i", "ii", "1", "2");
        assertThat(response.getHeaders().getContentDisposition().getFilename())
                .isEqualTo("book_labelled.pdf");
    }

    @Test
    @DisplayName("clear removes the labels and needs no ranges")
    void clearsLabels() throws Exception {
        ResponseEntity<Resource> labelled =
                controller.pageLabels(
                        request(pdf(3), "[{\"startPage\":1,\"style\":\"UPPER_ROMAN\"}]"));
        byte[] labelledBytes = labelled.getBody().getInputStream().readAllBytes();

        PageLabelsRequest clear =
                request(
                        new MockMultipartFile(
                                "fileInput",
                                "book.pdf",
                                MediaType.APPLICATION_PDF_VALUE,
                                labelledBytes),
                        null);
        clear.setClear(true);

        assertThat(labelsOf(controller.pageLabels(clear))).containsExactly("1", "2", "3");
    }

    @Test
    @DisplayName("refuses a request with no ranges")
    void refusesNoRanges() {
        assertThatThrownBy(() -> controller.pageLabels(request(pdf(2), null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("refuses a range that starts past the last page")
    void refusesPageOutOfRange() {
        assertThatThrownBy(
                        () ->
                                controller.pageLabels(
                                        request(pdf(2), "[{\"startPage\":9,\"style\":\"DECIMAL\"}]")))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
