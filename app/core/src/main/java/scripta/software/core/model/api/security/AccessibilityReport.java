package scripta.software.core.model.api.security;

import java.util.ArrayList;
import java.util.List;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * What the accessibility check found. Two layers are combined: the PDF/UA rules checked by veraPDF
 * (the standard's own test suite, whether or not the file claims PDF/UA) and a few quick checks
 * that name the most common problems in plain words.
 */
@Data
@NoArgsConstructor
public class AccessibilityReport {

    /** The profile checked: {@code ua1} or {@code ua2}. */
    private String profile;

    /** For example "PDF/UA-1". */
    private String standardName;

    /** True when veraPDF found no failed rule and the quick checks found no failure. */
    private boolean passed;

    /** True when the PDF/UA rules themselves found no failure. */
    private boolean compliant;

    private String summary;
    private int pageCount;

    /** The file is marked as tagged and has a structure tree. */
    private boolean tagged;

    private List<Check> checks = new ArrayList<>();

    /** Failed PDF/UA test assertions, counting every occurrence. */
    private int totalFailures;

    /** How many different rules failed; {@code ruleFailures} may list fewer. */
    private int failedRuleCount;

    /** Failed rules, most frequent first, each with how often it failed and example locations. */
    private List<RuleFailure> ruleFailures = new ArrayList<>();

    /** Set when the PDF/UA rules could not be run, with the reason. */
    private String validationError;

    private int figureCount;

    /**
     * Figures with no alternative description. A key is "page:n": the zero-based page, then the
     * figure's position among the undescribed figures on that page. It only identifies a figure
     * in this exact file.
     */
    private List<Figure> figuresNeedingDescription = new ArrayList<>();

    /** Things automatic checks cannot judge, to be reviewed by a person. */
    private List<String> manualChecks = new ArrayList<>();

    public enum Status {
        PASSED,
        FAILED,
        WARNING,
        SKIPPED
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Check {
        private String id;
        private String title;
        private Status status;
        private String detail;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RuleFailure {
        private String ruleId;
        private String specification;
        private String clause;
        private String testNumber;
        private String message;
        private int occurrences;
        private List<String> sampleLocations = new ArrayList<>();
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Figure {
        private String key;

        /** One-based page number, or 0 when the page is not known. */
        private int page;
    }
}
