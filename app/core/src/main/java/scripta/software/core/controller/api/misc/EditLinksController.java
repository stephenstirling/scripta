package scripta.software.core.controller.api.misc;

import java.io.IOException;
import java.util.List;
import java.util.Set;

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
import scripta.software.common.util.ExceptionUtils;
import scripta.software.common.util.GeneralUtils;
import scripta.software.common.util.TempFile;
import scripta.software.common.util.TempFileManager;
import scripta.software.common.util.WebResponseUtils;
import scripta.software.core.config.swagger.StandardPdfResponse;
import scripta.software.core.model.api.misc.EditLinksRequest;
import scripta.software.core.utils.LinkEditor;

/** Removes, rewrites and adds the clickable links of a PDF. */
@MiscApi
@RequiredArgsConstructor
public class EditLinksController {

    private final CustomPDFDocumentFactory pdfDocumentFactory;
    private final TempFileManager tempFileManager;

    @AutoJobPostMapping(
            value = "/edit-links",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
            resourceWeight = ResourceWeight.SMALL_WEIGHT)
    @StandardPdfResponse
    @ToolIO(produces = ToolFormat.PDF)
    @Operation(
            summary = "Edit the links in a PDF",
            description =
                    "Removes links (all, on some pages, or by web address), rewrites part of the"
                            + " web address of existing links, adds links to a web address or a"
                            + " page, and makes printed web addresses clickable. Applied in that"
                            + " order. Page content is not changed.")
    public ResponseEntity<Resource> editLinks(@ModelAttribute EditLinksRequest request)
            throws IOException {
        var file = request.getFileInput();
        List<LinkEditor.NewLink> newLinks = LinkEditor.parseNewLinks(request.getNewLinks());
        boolean rewrite = request.getReplaceFrom() != null && !request.getReplaceFrom().isEmpty();
        boolean anyRemoval =
                request.isRemoveAll()
                        || notBlank(request.getRemoveOnPages())
                        || notBlank(request.getRemoveUrlContaining());
        if (!anyRemoval && !rewrite && newLinks.isEmpty() && !request.isLinkPrintedUrls()) {
            throw ExceptionUtils.createIllegalArgumentException(
                    "error.editLinks.nothingToDo", "Choose at least one link change to make");
        }

        try (PDDocument document = pdfDocumentFactory.load(file)) {
            int pageCount = document.getNumberOfPages();
            Set<Integer> removePages = LinkEditor.parsePages(request.getRemoveOnPages(), pageCount);
            Set<Integer> searchPages =
                    LinkEditor.parsePages(request.getLinkPrintedUrlsOnPages(), pageCount);

            LinkEditor.removeLinks(
                    document, request.isRemoveAll(), removePages, request.getRemoveUrlContaining());
            LinkEditor.rewriteUrls(document, request.getReplaceFrom(), request.getReplaceTo());
            LinkEditor.addLinks(document, newLinks);
            if (request.isLinkPrintedUrls()) {
                LinkEditor.linkPrintedUrls(document, searchPages);
            }

            TempFile out = tempFileManager.createManagedTempFile(".pdf");
            try {
                document.save(out.getFile());
            } catch (IOException e) {
                out.close();
                throw e;
            }
            String name = GeneralUtils.generateFilename(file.getOriginalFilename(), "_links.pdf");
            return WebResponseUtils.pdfFileToWebResponse(out, name);
        }
    }

    private static boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }
}
