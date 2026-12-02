package scripta.software.core.controller.api.security;

import java.io.IOException;
import java.util.List;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.multipart.MultipartFile;

import io.swagger.v3.oas.annotations.Operation;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

import scripta.software.common.annotations.AutoJobPostMapping;
import scripta.software.common.annotations.api.SecurityApi;
import scripta.software.common.enumeration.ResourceWeight;
import scripta.software.common.model.tool.ToolFormat;
import scripta.software.common.model.tool.ToolIO;
import scripta.software.common.service.CustomPDFDocumentFactory;
import scripta.software.common.util.ExceptionUtils;
import scripta.software.common.util.GeneralUtils;
import scripta.software.common.util.TempFileManager;
import scripta.software.common.util.WebResponseUtils;
import scripta.software.core.config.swagger.StandardPdfResponse;
import scripta.software.core.model.api.security.AccessibilityBasicsRequest;
import scripta.software.core.utils.AccessibilityBasics;

@Slf4j
@SecurityApi
@RequiredArgsConstructor
public class AccessibilityBasicsController {

    private final CustomPDFDocumentFactory pdfDocumentFactory;
    private final TempFileManager tempFileManager;

    @AutoJobPostMapping(
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
            value = "/accessibility-basics",
            resourceWeight = ResourceWeight.MEDIUM_WEIGHT)
    @StandardPdfResponse
    @ToolIO(produces = ToolFormat.PDF)
    @Operation(
            summary = "Apply the basic accessibility fixes",
            description =
                    "Sets the document language and title, makes viewers show the title, and"
                            + " makes the tab order follow the structure. These clear common"
                            + " checker failures but do not tag the file or make it accessible by"
                            + " themselves.")
    public ResponseEntity<Resource> accessibilityBasics(
            @ModelAttribute AccessibilityBasicsRequest request) throws IOException {
        MultipartFile inputFile = request.getFileInput();
        if (inputFile == null || inputFile.isEmpty()) {
            throw ExceptionUtils.createRuntimeException(
                    "error.pdfRequired", "PDF file is required", null);
        }

        // Opened read-only so the factory leaves the metadata alone; the title is set below.
        try (PDDocument document = pdfDocumentFactory.load(inputFile, true)) {
            List<String> changed =
                    AccessibilityBasics.apply(
                            document,
                            request.getLanguage(),
                            request.getTitle(),
                            !Boolean.FALSE.equals(request.getShowTitle()),
                            !Boolean.FALSE.equals(request.getTabOrder()));
            log.info(
                    "Accessibility basics for '{}' changed: {}",
                    inputFile.getOriginalFilename(),
                    changed);

            return WebResponseUtils.pdfDocToWebResponse(
                    document,
                    GeneralUtils.generateFilename(
                            inputFile.getOriginalFilename(), "_accessible.pdf"),
                    tempFileManager);
        }
    }
}
