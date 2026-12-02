package scripta.software.core.controller.api.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.IOException;

import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockMultipartFile;
import org.verapdf.core.EncryptedPdfException;

import scripta.software.core.model.api.security.AccessibilityReport;
import scripta.software.core.model.api.security.AccessibilityReportRequest;
import scripta.software.core.service.AccessibilityReportService;

@DisplayName("AccessibilityReportController")
@ExtendWith(MockitoExtension.class)
class AccessibilityReportControllerTest {

    @Mock private AccessibilityReportService reportService;

    @InjectMocks private AccessibilityReportController controller;

    private static AccessibilityReportRequest request(String profile) {
        AccessibilityReportRequest request = new AccessibilityReportRequest();
        request.setFileInput(
                new MockMultipartFile(
                        "fileInput",
                        "test.pdf",
                        MediaType.APPLICATION_PDF_VALUE,
                        "%PDF-1.7".getBytes()));
        request.setProfile(profile);
        return request;
    }

    @Test
    @DisplayName("returns the report for the chosen profile")
    void returnsTheReport() throws Exception {
        AccessibilityReport report = new AccessibilityReport();
        report.setProfile("ua2");
        when(reportService.report(any(byte[].class), eq("ua2"))).thenReturn(report);

        ResponseEntity<AccessibilityReport> response =
                controller.accessibilityReport(request("ua2"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isSameAs(report);
    }

    @Test
    @DisplayName("the profile defaults to ua1")
    void defaultsToUa1() throws Exception {
        when(reportService.report(any(byte[].class), eq("ua1")))
                .thenReturn(new AccessibilityReport());

        controller.accessibilityReport(new AccessibilityReportRequestWithFile());

        verify(reportService).report(any(byte[].class), eq("ua1"));
    }

    /** A request that leaves the profile alone, as a client that omits it would. */
    private static final class AccessibilityReportRequestWithFile
            extends AccessibilityReportRequest {
        AccessibilityReportRequestWithFile() {
            setFileInput(
                    new MockMultipartFile(
                            "fileInput",
                            "test.pdf",
                            MediaType.APPLICATION_PDF_VALUE,
                            "%PDF-1.7".getBytes()));
        }
    }

    @Test
    @DisplayName("a missing file is rejected")
    void rejectsAMissingFile() {
        assertThrows(
                RuntimeException.class,
                () -> controller.accessibilityReport(new AccessibilityReportRequest()));
    }

    @Test
    @DisplayName("a password-protected file is reported as encrypted")
    void encryptedFiles() throws Exception {
        when(reportService.report(any(byte[].class), any()))
                .thenThrow(new InvalidPasswordException("password required"));

        RuntimeException error =
                assertThrows(
                        RuntimeException.class,
                        () -> controller.accessibilityReport(request("ua1")));

        assertThat(error.getMessage()).containsIgnoringCase("encrypted");
    }

    @Test
    @DisplayName("a file veraPDF finds encrypted is reported as encrypted too")
    void encryptedFilesFromVeraPdf() throws Exception {
        when(reportService.report(any(byte[].class), any()))
                .thenThrow(new EncryptedPdfException("encrypted"));

        assertThrows(RuntimeException.class, () -> controller.accessibilityReport(request("ua1")));
    }

    @Test
    @DisplayName("read errors are reported")
    void ioErrors() throws Exception {
        when(reportService.report(any(byte[].class), any())).thenThrow(new IOException("disk"));

        assertThrows(RuntimeException.class, () -> controller.accessibilityReport(request("ua1")));
    }
}
