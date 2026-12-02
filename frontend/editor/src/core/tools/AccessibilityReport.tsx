import { useTranslation } from "react-i18next";
import { createToolFlow } from "@app/components/tools/shared/createToolFlow";
import { useBaseTool } from "@app/hooks/tools/shared/useBaseTool";
import { BaseToolProps, ToolComponent } from "@app/types/tool";
import {
  useAccessibilityReportParameters,
  defaultParameters,
} from "@app/hooks/tools/accessibilityReport/useAccessibilityReportParameters";
import {
  useAccessibilityReportOperation,
  AccessibilityReportOperationHook,
} from "@app/hooks/tools/accessibilityReport/useAccessibilityReportOperation";
import AccessibilityReportSettings from "@app/components/tools/accessibilityReport/AccessibilityReportSettings";
import AccessibilityReportResults from "@app/components/tools/accessibilityReport/AccessibilityReportResults";

const AccessibilityReport = (props: BaseToolProps) => {
  const { t } = useTranslation();

  const base = useBaseTool(
    "accessibilityReport",
    useAccessibilityReportParameters,
    useAccessibilityReportOperation,
    props,
  );

  const operation = base.operation as AccessibilityReportOperationHook;
  const hasResults = operation.results.length > 0;
  const showResultsStep =
    hasResults || operation.isLoading || !!operation.errorMessage;

  return createToolFlow({
    files: {
      selectedFiles: base.selectedFiles,
      isCollapsed: hasResults,
    },
    steps: [
      {
        title: t("accessibilityReport.settings.title", "Check Settings"),
        isCollapsed: base.settingsCollapsed,
        onCollapsedClick: base.settingsCollapsed
          ? base.handleSettingsReset
          : undefined,
        content: (
          <AccessibilityReportSettings
            parameters={base.params.parameters}
            onParameterChange={base.params.updateParameter}
            disabled={operation.isLoading || base.endpointLoading}
          />
        ),
      },
      {
        title: t("accessibilityReport.results", "Accessibility Report"),
        isVisible: showResultsStep,
        isCollapsed: false,
        content: (
          <AccessibilityReportResults
            results={operation.results}
            isLoading={operation.isLoading}
            errorMessage={operation.errorMessage}
          />
        ),
      },
    ],
    executeButton: {
      text: t("accessibilityReport.submit", "Check accessibility"),
      loadingText: t("loading", "Loading..."),
      onClick: base.handleExecute,
      endpointEnabled: base.endpointEnabled,
      paramsValid: base.params.validateParameters(),
      isVisible: true,
    },
    review: {
      isVisible: false,
      operation: base.operation,
      title: t("accessibilityReport.results", "Accessibility Report"),
      onUndo: base.handleUndo,
    },
  });
};

const AccessibilityReportTool = AccessibilityReport as ToolComponent;
AccessibilityReportTool.tool = () => useAccessibilityReportOperation;
AccessibilityReportTool.getDefaultParameters = () => ({ ...defaultParameters });

export default AccessibilityReportTool;
