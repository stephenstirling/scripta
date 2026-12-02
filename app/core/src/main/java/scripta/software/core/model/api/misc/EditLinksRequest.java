package scripta.software.core.model.api.misc;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;

import lombok.Data;
import lombok.EqualsAndHashCode;

import scripta.software.common.model.api.PDFFile;

@Data
@EqualsAndHashCode(callSuper = true)
public class EditLinksRequest extends PDFFile {

    @Schema(
            description = "Remove every link in the document",
            defaultValue = "false",
            requiredMode = RequiredMode.NOT_REQUIRED)
    private boolean removeAll;

    @Schema(
            description =
                    "Remove every link on these pages. Accepts ranges such as 1,3,5-9, or 'all'.",
            example = "1,3,5-9",
            requiredMode = RequiredMode.NOT_REQUIRED)
    private String removeOnPages;

    @Schema(
            description =
                    "Remove links whose web address contains this text, ignoring case. Page links"
                            + " are not affected.",
            example = "tracking.example.com",
            requiredMode = RequiredMode.NOT_REQUIRED)
    private String removeUrlContaining;

    @Schema(
            description =
                    "Text to find inside the web address of every link, case-sensitive. Used with"
                            + " replaceTo.",
            example = "http://old.example.com",
            requiredMode = RequiredMode.NOT_REQUIRED)
    private String replaceFrom;

    @Schema(
            description = "Text that replaces replaceFrom. May be empty.",
            example = "https://new.example.com",
            requiredMode = RequiredMode.NOT_REQUIRED)
    private String replaceTo;

    @Schema(
            description =
                    "JSON array of links to add. Each has page (from 1), x and y (points from the"
                            + " top-left of the page), width and height (points, above 0), and"
                            + " either url or targetPage (from 1).",
            example =
                    "[{\"page\":1,\"x\":72,\"y\":100,\"width\":200,\"height\":18,"
                            + "\"url\":\"https://example.com\"}]",
            requiredMode = RequiredMode.NOT_REQUIRED)
    private String newLinks;

    @Schema(
            description =
                    "Make printed web addresses (http://, https:// or www.) clickable where they"
                            + " are not links already",
            defaultValue = "false",
            requiredMode = RequiredMode.NOT_REQUIRED)
    private boolean linkPrintedUrls;

    @Schema(
            description =
                    "Pages searched for printed web addresses. Accepts ranges such as 1,3,5-9, or"
                            + " 'all'. Blank means every page.",
            example = "all",
            requiredMode = RequiredMode.NOT_REQUIRED)
    private String linkPrintedUrlsOnPages;
}
