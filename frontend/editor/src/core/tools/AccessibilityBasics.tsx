import { useTranslation } from "react-i18next";
import { createToolFlow } from "@app/components/tools/shared/createToolFlow";
import AccessibilityBasicsSettings from "@app/components/tools/accessibilityBasics/AccessibilityBasicsSettings";
import { useAccessibilityBasicsParameters } from "@app/hooks/tools/accessibilityBasics/useAccessibilityBasicsParameters";
import { useAccessibilityBasicsOperation } from "@app/hooks/tools/accessibilityBasics/useAccessibilityBasicsOperation";
import { useBaseTool } from "@app/hooks/tools/shared/useBaseTool";
import { BaseToolProps, ToolComponent } from "@app/types/tool";

const AccessibilityBasics = (props: BaseToolProps) => {
  const { t } = useTranslation();

  const base = useBaseTool(
    "accessibilityBasics",
    useAccessibilityBasicsParameters,
    useAccessibilityBasicsOperation,
    props,
  );

  return createToolFlow({
    files: {
      selectedFiles: base.selectedFiles,
      isCollapsed: base.hasResults,
    },
    steps: [
      {
        title: t("accessibilityBasics.steps.settings", "Settings"),
        isCollapsed: base.settingsCollapsed,
        onCollapsedClick: base.settingsCollapsed
          ? base.handleSettingsReset
          : undefined,
        content: (
          <AccessibilityBasicsSettings
            parameters={base.params.parameters}
            onParameterChange={base.params.updateParameter}
            disabled={base.endpointLoading}
          />
        ),
      },
    ],
    executeButton: {
      text: t("accessibilityBasics.submit", "Apply fixes"),
      isVisible: !base.hasResults,
      loadingText: t("loading"),
      onClick: base.handleExecute,
      endpointEnabled: base.endpointEnabled,
      paramsValid: base.params.validateParameters(),
    },
    review: {
      isVisible: base.hasResults,
      operation: base.operation,
      title: t("accessibilityBasics.results", "Fixed file"),
      onFileClick: base.handleThumbnailClick,
      onUndo: base.handleUndo,
    },
  });
};

AccessibilityBasics.tool = () => useAccessibilityBasicsOperation;

export default AccessibilityBasics as ToolComponent;
