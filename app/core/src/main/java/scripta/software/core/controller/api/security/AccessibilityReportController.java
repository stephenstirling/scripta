package scripta.software.core.controller.api.security;

import java.io.IOException;

import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.multipart.MultipartFile;
import org.verapdf.core.EncryptedPdfException;

import io.swagger.v3.oas.annotations.Operation;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

import scripta.software.common.annotations.AutoJobPostMapping;
import scripta.software.common.annotations.api.SecurityApi;
import scripta.software.common.enumeration.ResourceWeight;
import scripta.software.common.model.tool.ToolFormat;
import scripta.software.common.model.tool.ToolIO;
import scripta.software.common.util.ExceptionUtils;
import scripta.software.core.model.api.security.AccessibilityReport;
import scripta.software.core.model.api.security.AccessibilityReportRequest;
import scripta.software.core.service.AccessibilityReportService;

@SecurityApi
@RequiredArgsConstructor
@Slf4j
public class AccessibilityReportController {

    private final AccessibilityReportService reportService;

    @ToolIO(produces = ToolFormat.JSON)
    @Operation(
            summary = "Check a PDF for accessibility",
            description =
                    "Checks a PDF against PDF/UA, whether or not it claims to be accessible, and"
                            + " lists what to fix: missing title, language or tags, figures without"
                            + " descriptions, scanned pages and the PDF/UA rules that fail."
                            + " Reading order, contrast and the quality of descriptions still need"
                            + " a person.")
    @AutoJobPostMapping(
            value = "/accessibility-report",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
            resourceWeight = ResourceWeight.MEDIUM_WEIGHT)
    public ResponseEntity<AccessibilityReport> accessibilityReport(
            @ModelAttribute AccessibilityReportRequest request) {

        MultipartFile file = request.getFileInput();
        if (file == null || file.isEmpty()) {
            throw ExceptionUtils.createRuntimeException(
                    "error.pdfRequired", "PDF file is required", null);
        }

        try {
            log.info("Checking accessibility of '{}'", file.getOriginalFilename());
            return ResponseEntity.ok(
                    reportService.report(file.getBytes(), request.getProfile()));
        } catch (InvalidPasswordException | EncryptedPdfException e) {
            throw ExceptionUtils.createRuntimeException(
                    "error.encryptedPdf",
                    "Cannot check an encrypted PDF. Please remove the password first: {0}",
                    e,
                    e.getMessage());
        } catch (IOException e) {
            log.error("IO exception checking '{}'", file.getOriginalFilename(), e);
            throw ExceptionUtils.createRuntimeException(
                    "error.ioException",
                    "IO error during the accessibility check: {0}",
                    e,
                    e.getMessage());
        }
    }
}
