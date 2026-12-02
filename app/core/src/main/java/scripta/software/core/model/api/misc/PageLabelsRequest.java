package scripta.software.core.model.api.misc;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;

import lombok.Data;
import lombok.EqualsAndHashCode;

import scripta.software.common.model.api.PDFFile;

@Data
@EqualsAndHashCode(callSuper = true)
public class PageLabelsRequest extends PDFFile {

    @Schema(
            description =
                    "JSON array of label ranges. Each range has startPage (from 1), style"
                            + " (DECIMAL, UPPER_ROMAN, LOWER_ROMAN, UPPER_LETTERS, LOWER_LETTERS or"
                            + " NONE), prefix (optional) and startValue (optional, from 1). A range"
                            + " runs until the next one starts. Ignored when clear is true.",
            example =
                    "[{\"startPage\":1,\"style\":\"LOWER_ROMAN\"},"
                            + "{\"startPage\":5,\"style\":\"DECIMAL\",\"startValue\":1}]",
            requiredMode = RequiredMode.NOT_REQUIRED)
    private String ranges;

    @Schema(
            description = "Remove all page labels instead of setting them",
            defaultValue = "false",
            requiredMode = RequiredMode.NOT_REQUIRED)
    private boolean clear;
}
