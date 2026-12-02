import {
  FIXABLE_CHECK_IDS,
  type AccessibilityReportData,
} from "@app/types/accessibilityReport";

/** How many undescribed figures sit on each page, in page order. Page 0 means unknown. */
export const figuresByPage = (
  figures: AccessibilityReportData["figuresNeedingDescription"],
): { page: number; count: number }[] => {
  const counts = new Map<number, number>();
  for (const figure of figures) {
    counts.set(figure.page, (counts.get(figure.page) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([page, count]) => ({ page, count }))
    .sort((a, b) => a.page - b.page);
};

/** Whether a failure that the "Accessibility Basics" tool can fix is present. */
export const hasFixableFailure = (report: AccessibilityReportData): boolean =>
  report.checks.some(
    (check) =>
      check.status === "FAILED" &&
      (FIXABLE_CHECK_IDS as readonly string[]).includes(check.id),
  );
