import { useTranslation } from "react-i18next";
import { createToolFlow } from "@app/components/tools/shared/createToolFlow";
import PageLabelsSettings from "@app/components/tools/pageLabels/PageLabelsSettings";
import { usePageLabelsParameters } from "@app/hooks/tools/pageLabels/usePageLabelsParameters";
import { usePageLabelsOperation } from "@app/hooks/tools/pageLabels/usePageLabelsOperation";
import { useBaseTool } from "@app/hooks/tools/shared/useBaseTool";
import { BaseToolProps, ToolComponent } from "@app/types/tool";

const PageLabels = (props: BaseToolProps) => {
  const { t } = useTranslation();

  const base = useBaseTool(
    "pageLabels",
    usePageLabelsParameters,
    usePageLabelsOperation,
    props,
  );

  return createToolFlow({
    files: {
      selectedFiles: base.selectedFiles,
      isCollapsed: base.hasResults,
    },
    steps: [
      {
        title: t("pageLabels.steps.labels", "Page labels"),
        isCollapsed: base.settingsCollapsed,
        onCollapsedClick: base.settingsCollapsed
          ? base.handleSettingsReset
          : undefined,
        content: (
          <PageLabelsSettings
            parameters={base.params.parameters}
            onParameterChange={base.params.updateParameter}
            disabled={base.endpointLoading}
          />
        ),
      },
    ],
    executeButton: {
      text: t("pageLabels.submit", "Apply page labels"),
      isVisible: !base.hasResults,
      loadingText: t("loading"),
      onClick: base.handleExecute,
      endpointEnabled: base.endpointEnabled,
      paramsValid: base.params.validateParameters(),
    },
    review: {
      isVisible: base.hasResults,
      operation: base.operation,
      title: t("pageLabels.results.title", "Labelled file"),
      onFileClick: base.handleThumbnailClick,
      onUndo: base.handleUndo,
    },
  });
};

PageLabels.tool = () => usePageLabelsOperation;

export default PageLabels as ToolComponent;
