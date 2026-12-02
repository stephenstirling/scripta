package scripta.software.core.model.api.security;

import io.swagger.v3.oas.annotations.media.Schema;

import lombok.Data;
import lombok.EqualsAndHashCode;

import scripta.software.common.model.api.PDFFile;

@Data
@EqualsAndHashCode(callSuper = true)
public class AccessibilityBasicsRequest extends PDFFile {

    @Schema(
            description =
                    "Document language as a BCP 47 tag, for example en-US or fr. Leave empty to"
                            + " keep the current language.",
            example = "en-US",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED)
    private String language;

    @Schema(
            description =
                    "Document title, written to the document information and to the XMP"
                            + " metadata. Leave empty to keep the current title.",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED)
    private String title;

    @Schema(
            description = "Make viewers show the document title instead of the file name",
            defaultValue = "true",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED)
    private Boolean showTitle = true;

    @Schema(
            description = "Make the tab key follow the document structure on every page",
            defaultValue = "true",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED)
    private Boolean tabOrder = true;
}
