import { useTranslation } from "react-i18next";
import { createToolFlow } from "@app/components/tools/shared/createToolFlow";
import EditLinksSettings from "@app/components/tools/editLinks/EditLinksSettings";
import { useEditLinksParameters } from "@app/hooks/tools/editLinks/useEditLinksParameters";
import { useEditLinksOperation } from "@app/hooks/tools/editLinks/useEditLinksOperation";
import { useBaseTool } from "@app/hooks/tools/shared/useBaseTool";
import { BaseToolProps, ToolComponent } from "@app/types/tool";

const EditLinks = (props: BaseToolProps) => {
  const { t } = useTranslation();

  const base = useBaseTool(
    "editLinks",
    useEditLinksParameters,
    useEditLinksOperation,
    props,
  );

  return createToolFlow({
    files: {
      selectedFiles: base.selectedFiles,
      isCollapsed: base.hasResults,
    },
    steps: [
      {
        title: t("editLinks.steps.changes", "Link changes"),
        isCollapsed: base.settingsCollapsed,
        onCollapsedClick: base.settingsCollapsed
          ? base.handleSettingsReset
          : undefined,
        content: (
          <EditLinksSettings
            parameters={base.params.parameters}
            onParameterChange={base.params.updateParameter}
            disabled={base.endpointLoading}
          />
        ),
      },
    ],
    executeButton: {
      text: t("editLinks.submit", "Apply link changes"),
      isVisible: !base.hasResults,
      loadingText: t("loading"),
      onClick: base.handleExecute,
      endpointEnabled: base.endpointEnabled,
      paramsValid: base.params.validateParameters(),
    },
    review: {
      isVisible: base.hasResults,
      operation: base.operation,
      title: t("editLinks.results.title", "Updated file"),
      onFileClick: base.handleThumbnailClick,
      onUndo: base.handleUndo,
    },
  });
};

EditLinks.tool = () => useEditLinksOperation;

export default EditLinks as ToolComponent;
