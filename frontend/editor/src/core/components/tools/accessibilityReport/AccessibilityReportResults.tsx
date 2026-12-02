import { useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Divider,
  Group,
  Loader,
  Stack,
  Text,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Button } from "@app/ui/Button";
import { useToolWorkflow } from "@app/contexts/ToolWorkflowContext";
import type {
  AccessibilityCheckStatus,
  AccessibilityReportData,
  AccessibilityReportEntry,
} from "@app/types/accessibilityReport";
import {
  figuresByPage,
  hasFixableFailure,
} from "@app/utils/accessibilityReport";

/** How many failed rules to show before "Show all". */
const RULE_PREVIEW = 8;

const STATUS_BADGE: Record<
  AccessibilityCheckStatus,
  { color: string; labelKey: string; fallback: string }
> = {
  PASSED: {
    color: "green",
    labelKey: "accessibilityReport.status.passed",
    fallback: "Passed",
  },
  FAILED: {
    color: "red",
    labelKey: "accessibilityReport.status.failed",
    fallback: "Failed",
  },
  WARNING: {
    color: "yellow",
    labelKey: "accessibilityReport.status.warning",
    fallback: "Warning",
  },
  SKIPPED: {
    color: "gray",
    labelKey: "accessibilityReport.status.skipped",
    fallback: "Skipped",
  },
};

interface SectionTitleProps {
  children: React.ReactNode;
}

const SectionTitle = ({ children }: SectionTitleProps) => (
  <Text size="sm" fw={600}>
    {children}
  </Text>
);

const ReportView = ({ report }: { report: AccessibilityReportData }) => {
  const { t } = useTranslation();
  const { handleToolSelect } = useToolWorkflow();
  const [showAllRules, setShowAllRules] = useState(false);

  const shownRules = showAllRules
    ? report.ruleFailures
    : report.ruleFailures.slice(0, RULE_PREVIEW);
  const hiddenRules = report.ruleFailures.length - shownRules.length;
  const pages = useMemo(
    () => figuresByPage(report.figuresNeedingDescription),
    [report.figuresNeedingDescription],
  );

  return (
    <Stack gap="md">
      <Alert
        color={report.passed ? "green" : "orange"}
        title={
          report.passed
            ? t("accessibilityReport.result.passed", "No problems found")
            : t("accessibilityReport.result.failed", "Problems found")
        }
      >
        <Text size="sm">{report.summary}</Text>
      </Alert>

      <Stack gap="xs">
        <SectionTitle>
          {t("accessibilityReport.checks.title", "Quick checks")}
        </SectionTitle>
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {report.checks.map((check) => {
            const badge = STATUS_BADGE[check.status];
            return (
              <li
                key={check.id}
                style={{ marginBottom: "var(--mantine-spacing-xs)" }}
              >
                <Group gap="xs" wrap="nowrap" align="flex-start">
                  <Badge
                    color={badge.color}
                    variant="light"
                    style={{ flexShrink: 0 }}
                  >
                    {t(badge.labelKey, badge.fallback)}
                  </Badge>
                  <div>
                    <Text size="sm">{check.title}</Text>
                    {check.detail && (
                      <Text size="xs" c="dimmed">
                        {check.detail}
                      </Text>
                    )}
                  </div>
                </Group>
              </li>
            );
          })}
        </ul>
        {hasFixableFailure(report) && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleToolSelect("accessibilityBasics")}
          >
            {t("accessibilityReport.fixBasics", "Fix the basics")}
          </Button>
        )}
      </Stack>

      {report.validationError && (
        <Alert color="yellow">
          <Text size="sm">
            {t(
              "accessibilityReport.validationError",
              "The {{standard}} rules could not be run on this file.",
              { standard: report.standardName },
            )}
          </Text>
        </Alert>
      )}

      {report.failedRuleCount > 0 && (
        <Stack gap="xs">
          <SectionTitle>
            {t(
              "accessibilityReport.rules.title",
              "{{standard}} rules that failed ({{count}})",
              { standard: report.standardName, count: report.failedRuleCount },
            )}
          </SectionTitle>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {shownRules.map((rule, index) => (
              <li
                key={`${rule.ruleId ?? "rule"}-${index}`}
                style={{ marginBottom: "var(--mantine-spacing-xs)" }}
              >
                <Text size="sm">{rule.message || rule.ruleId}</Text>
                <Text size="xs" c="dimmed">
                  {[
                    rule.clause
                      ? t(
                          "accessibilityReport.rules.clause",
                          "Clause {{clause}}",
                          {
                            clause: rule.clause,
                          },
                        )
                      : null,
                    t("accessibilityReport.rules.times", "{{count}} time(s)", {
                      count: rule.occurrences,
                    }),
                    ...rule.sampleLocations,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </li>
            ))}
          </ul>
          {hiddenRules > 0 && (
            <Button
              variant="quiet"
              size="sm"
              onClick={() => setShowAllRules(true)}
            >
              {t("accessibilityReport.rules.showAll", "Show all {{count}}", {
                count: report.ruleFailures.length,
              })}
            </Button>
          )}
          {report.failedRuleCount > report.ruleFailures.length && (
            <Text size="xs" c="dimmed">
              {t(
                "accessibilityReport.rules.truncated",
                "Only the {{shown}} most frequent rules are listed.",
                { shown: report.ruleFailures.length },
              )}
            </Text>
          )}
        </Stack>
      )}

      {pages.length > 0 && (
        <Stack gap="xs">
          <SectionTitle>
            {t(
              "accessibilityReport.figures.title",
              "Figures without a description ({{count}})",
              { count: report.figuresNeedingDescription.length },
            )}
          </SectionTitle>
          <Text size="sm">
            {pages
              .map(({ page, count }) =>
                page > 0
                  ? t(
                      "accessibilityReport.figures.page",
                      "Page {{page}} ({{count}})",
                      {
                        page,
                        count,
                      },
                    )
                  : t(
                      "accessibilityReport.figures.unknownPage",
                      "Unknown page ({{count}})",
                      {
                        count,
                      },
                    ),
              )
              .join(", ")}
          </Text>
        </Stack>
      )}

      {report.manualChecks.length > 0 && (
        <Stack gap="xs">
          <SectionTitle>
            {t("accessibilityReport.manual.title", "Still needs a person")}
          </SectionTitle>
          <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
            {report.manualChecks.map((item) => (
              <li key={item}>
                <Text size="sm">{item}</Text>
              </li>
            ))}
          </ul>
        </Stack>
      )}
    </Stack>
  );
};

interface AccessibilityReportResultsProps {
  results: AccessibilityReportEntry[];
  isLoading: boolean;
  errorMessage: string | null;
}

const AccessibilityReportResults = ({
  results,
  isLoading,
  errorMessage,
}: AccessibilityReportResultsProps) => {
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <Group gap="xs">
        <Loader size="sm" />
        <Text size="sm">
          {t("accessibilityReport.processing", "Checking accessibility...")}
        </Text>
      </Group>
    );
  }

  return (
    <Stack gap="lg">
      {errorMessage && (
        <Alert color="red">
          <Text size="sm">{errorMessage}</Text>
        </Alert>
      )}
      {results.map((entry, index) => (
        <Stack key={entry.fileId} gap="sm">
          {index > 0 && <Divider />}
          <Text size="sm" fw={600} style={{ wordBreak: "break-word" }}>
            {entry.fileName}
          </Text>
          {entry.error ? (
            <Alert color="red">
              <Text size="sm">{entry.error}</Text>
            </Alert>
          ) : (
            entry.report && <ReportView report={entry.report} />
          )}
        </Stack>
      ))}
    </Stack>
  );
};

export default AccessibilityReportResults;
