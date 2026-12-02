package scripta.software.core.controller.api.misc;

import java.io.IOException;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ModelAttribute;

import io.swagger.v3.oas.annotations.Operation;

import lombok.RequiredArgsConstructor;

import scripta.software.common.annotations.AutoJobPostMapping;
import scripta.software.common.annotations.api.MiscApi;
import scripta.software.common.enumeration.ResourceWeight;
import scripta.software.common.model.tool.ToolFormat;
import scripta.software.common.model.tool.ToolIO;
import scripta.software.common.service.CustomPDFDocumentFactory;
import scripta.software.common.util.GeneralUtils;
import scripta.software.common.util.TempFile;
import scripta.software.common.util.TempFileManager;
import scripta.software.common.util.WebResponseUtils;
import scripta.software.core.config.swagger.StandardPdfResponse;
import scripta.software.core.model.api.misc.PageLabelsRequest;
import scripta.software.core.utils.PageLabelEditor;

/** Sets or removes the page labels a PDF viewer shows, such as i, ii, iii before 1, 2, 3. */
@MiscApi
@RequiredArgsConstructor
public class PageLabelsController {

    private final CustomPDFDocumentFactory pdfDocumentFactory;
    private final TempFileManager tempFileManager;

    @AutoJobPostMapping(
            value = "/page-labels",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
            resourceWeight = ResourceWeight.SMALL_WEIGHT)
    @StandardPdfResponse
    @ToolIO(produces = ToolFormat.PDF)
    @Operation(
            summary = "Set or remove page labels",
            description =
                    "Changes the numbering a PDF viewer shows for each page (for example"
                            + " i, ii, iii for front matter, then 1, 2, 3). Page content is not"
                            + " changed. Existing labels are replaced.")
    public ResponseEntity<Resource> pageLabels(@ModelAttribute PageLabelsRequest request)
            throws IOException {
        var file = request.getFileInput();
        var ranges = request.isClear() ? null : PageLabelEditor.parseRanges(request.getRanges());

        try (PDDocument document = pdfDocumentFactory.load(file)) {
            if (request.isClear()) {
                PageLabelEditor.clear(document);
            } else {
                PageLabelEditor.apply(document, ranges);
            }

            TempFile out = tempFileManager.createManagedTempFile(".pdf");
            try {
                document.save(out.getFile());
            } catch (IOException e) {
                out.close();
                throw e;
            }
            String name = GeneralUtils.generateFilename(file.getOriginalFilename(), "_labelled.pdf");
            return WebResponseUtils.pdfFileToWebResponse(out, name);
        }
    }
}
