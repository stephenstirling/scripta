/** What `/api/v1/security/accessibility-report` returns for one file. */
export type AccessibilityCheckStatus =
  | "PASSED"
  | "FAILED"
  | "WARNING"
  | "SKIPPED";

export interface AccessibilityCheck {
  id: string;
  title: string;
  status: AccessibilityCheckStatus;
  detail?: string | null;
}

/** One failed PDF/UA rule, with how often it failed. */
export interface AccessibilityRuleFailure {
  ruleId?: string | null;
  specification?: string | null;
  clause?: string | null;
  testNumber?: string | null;
  message?: string | null;
  occurrences: number;
  sampleLocations: string[];
}

export interface AccessibilityFigure {
  /** "page:n" - only identifies a figure in this exact file. */
  key: string;
  /** One-based page number, or 0 when the page is not known. */
  page: number;
}

export interface AccessibilityReportData {
  profile: "ua1" | "ua2";
  standardName: string;
  /** No failed PDF/UA rule and no failed quick check. */
  passed: boolean;
  /** No failed PDF/UA rule. */
  compliant: boolean;
  summary: string;
  pageCount: number;
  tagged: boolean;
  checks: AccessibilityCheck[];
  totalFailures: number;
  failedRuleCount: number;
  ruleFailures: AccessibilityRuleFailure[];
  validationError?: string | null;
  figureCount: number;
  figuresNeedingDescription: AccessibilityFigure[];
  manualChecks: string[];
}

/** The result for one selected file: a report, or why there is none. */
export interface AccessibilityReportEntry {
  fileId: string;
  fileName: string;
  report: AccessibilityReportData | null;
  error: string | null;
}

/** The quick checks that the "Accessibility Basics" tool can fix. */
export const FIXABLE_CHECK_IDS = ["title", "displayTitle", "language"] as const;
