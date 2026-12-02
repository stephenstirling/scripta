package scripta.software.core.controller.api.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.file.Files;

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
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockMultipartFile;

import scripta.software.common.service.CustomPDFDocumentFactory;
import scripta.software.common.util.TempFile;
import scripta.software.common.util.TempFileManager;
import scripta.software.core.model.api.security.AccessibilityBasicsRequest;

@DisplayName("AccessibilityBasicsController")
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AccessibilityBasicsControllerTest {

    @Mock private CustomPDFDocumentFactory pdfDocumentFactory;
    @Mock private TempFileManager tempFileManager;

    @InjectMocks private AccessibilityBasicsController controller;

    private byte[] pdfBytes;

    @BeforeEach
    void setUp() throws Exception {
        lenient()
                .when(tempFileManager.createManagedTempFile(anyString()))
                .thenAnswer(
                        inv -> {
                            File f =
                                    Files.createTempFile("test", inv.<String>getArgument(0))
                                            .toFile();
                            TempFile tf = mock(TempFile.class);
                            lenient().when(tf.getFile()).thenReturn(f);
                            lenient().when(tf.getPath()).thenReturn(f.toPath());
                            return tf;
                        });
        try (PDDocument document = new PDDocument()) {
            document.addPage(new PDPage());
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            document.save(out);
            pdfBytes = out.toByteArray();
        }
        lenient()
                .when(pdfDocumentFactory.load(any(MockMultipartFile.class), anyBoolean()))
                .thenAnswer(inv -> Loader.loadPDF(pdfBytes));
    }

    private AccessibilityBasicsRequest request() {
        AccessibilityBasicsRequest request = new AccessibilityBasicsRequest();
        request.setFileInput(
                new MockMultipartFile(
                        "fileInput", "report.pdf", MediaType.APPLICATION_PDF_VALUE, pdfBytes));
        return request;
    }

    @Test
    @DisplayName("returns the fixed file under a new name")
    void returnsTheFixedFile() throws Exception {
        AccessibilityBasicsRequest request = request();
        request.setLanguage("en-US");
        request.setTitle("A report");

        ResponseEntity<Resource> response = controller.accessibilityBasics(request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getContentDisposition().getFilename())
                .contains("report_accessible");
        byte[] body;
        try (InputStream in = response.getBody().getInputStream()) {
            body = in.readAllBytes();
        }
        try (PDDocument fixed = Loader.loadPDF(body)) {
            assertThat(fixed.getDocumentCatalog().getLanguage()).isEqualTo("en-US");
            assertThat(fixed.getDocumentInformation().getTitle()).isEqualTo("A report");
        }
    }

    @Test
    @DisplayName("a bad language tag is rejected")
    void rejectsABadLanguage() {
        AccessibilityBasicsRequest request = request();
        request.setLanguage("english");

        assertThrows(IllegalArgumentException.class, () -> controller.accessibilityBasics(request));
    }

    @Test
    @DisplayName("a missing file is rejected")
    void rejectsAMissingFile() {
        assertThrows(
                RuntimeException.class,
                () -> controller.accessibilityBasics(new AccessibilityBasicsRequest()));
    }
}
