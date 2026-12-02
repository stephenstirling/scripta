package scripta.software.core.model.api.security;

import io.swagger.v3.oas.annotations.media.Schema;

import lombok.Data;
import lombok.EqualsAndHashCode;

import scripta.software.common.model.api.PDFFile;

@Data
@EqualsAndHashCode(callSuper = true)
public class AccessibilityReportRequest extends PDFFile {

    @Schema(
            description = "Profile to check against",
            allowableValues = {"ua1", "ua2"},
            defaultValue = "ua1",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED)
    private String profile = "ua1";
}
