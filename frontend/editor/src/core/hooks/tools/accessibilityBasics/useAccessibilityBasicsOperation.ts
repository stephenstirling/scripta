import { useTranslation } from "react-i18next";
import {
  useToolOperation,
  defineSingleFileTool,
} from "@app/hooks/tools/shared/useToolOperation";
import {
  objectToFormData,
  type ToolApiParams,
  type ToolEndpoint,
} from "@app/hooks/tools/shared/toolApiMapping";
import { createStandardErrorHandler } from "@app/utils/toolErrorHandler";
import {
  validateAccessibilityBasicsParameters,
  AccessibilityBasicsParameters,
  defaultParameters,
} from "@app/hooks/tools/accessibilityBasics/useAccessibilityBasicsParameters";

const ENDPOINT = "/api/v1/security/accessibility-basics" satisfies ToolEndpoint;
type AccessibilityBasicsApiParams = ToolApiParams[typeof ENDPOINT];

// An empty language or title is left out, which tells the server to keep the file's own.
export const accessibilityBasicsToApiParams = (
  parameters: AccessibilityBasicsParameters,
): AccessibilityBasicsApiParams => ({
  language: parameters.language.trim() || undefined,
  title: parameters.title.trim() || undefined,
  showTitle: parameters.showTitle,
  tabOrder: parameters.tabOrder,
});

export const accessibilityBasicsFromApiParams = (
  apiParams: AccessibilityBasicsApiParams,
): Partial<AccessibilityBasicsParameters> => ({
  language: apiParams.language ?? defaultParameters.language,
  title: apiParams.title ?? defaultParameters.title,
  showTitle: apiParams.showTitle ?? defaultParameters.showTitle,
  tabOrder: apiParams.tabOrder ?? defaultParameters.tabOrder,
});

export const buildAccessibilityBasicsFormData = (
  parameters: AccessibilityBasicsParameters,
  file: File,
): FormData =>
  objectToFormData(accessibilityBasicsToApiParams(parameters), {
    fileInput: file,
  });

export const accessibilityBasicsOperationConfig = defineSingleFileTool({
  validateParams: validateAccessibilityBasicsParameters,
  buildFormData: buildAccessibilityBasicsFormData,
  toApiParams: accessibilityBasicsToApiParams,
  fromApiParams: accessibilityBasicsFromApiParams,
  operationType: "accessibilityBasics",
  endpoint: ENDPOINT,
  defaultParameters,
});

export const useAccessibilityBasicsOperation = () => {
  const { t } = useTranslation();

  return useToolOperation<AccessibilityBasicsParameters>({
    ...accessibilityBasicsOperationConfig,
    getErrorMessage: createStandardErrorHandler(
      t(
        "accessibilityBasics.error.failed",
        "An error occurred while applying the accessibility fixes.",
      ),
    ),
  });
};
