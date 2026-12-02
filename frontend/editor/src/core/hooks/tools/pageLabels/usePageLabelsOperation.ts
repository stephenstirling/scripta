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
import { parseRanges, serializeRanges } from "@app/utils/pageLabels";
import {
  validatePageLabelsParameters,
  PageLabelsParameters,
  defaultParameters,
} from "@app/hooks/tools/pageLabels/usePageLabelsParameters";

const ENDPOINT = "/api/v1/misc/page-labels" satisfies ToolEndpoint;
type PageLabelsApiParams = ToolApiParams[typeof ENDPOINT];

// The ranges travel as one JSON field; they are left out when the labels are being removed.
export const pageLabelsToApiParams = (
  parameters: PageLabelsParameters,
): PageLabelsApiParams => ({
  ranges: parameters.clear ? undefined : serializeRanges(parameters.ranges),
  clear: parameters.clear,
});

export const pageLabelsFromApiParams = (
  apiParams: PageLabelsApiParams,
): Partial<PageLabelsParameters> => {
  const ranges = parseRanges(apiParams.ranges);
  return {
    ranges: ranges.length > 0 ? ranges : defaultParameters.ranges,
    clear: apiParams.clear ?? defaultParameters.clear,
  };
};

export const buildPageLabelsFormData = (
  parameters: PageLabelsParameters,
  file: File,
): FormData =>
  objectToFormData(pageLabelsToApiParams(parameters), { fileInput: file });

export const pageLabelsOperationConfig = defineSingleFileTool({
  validateParams: validatePageLabelsParameters,
  buildFormData: buildPageLabelsFormData,
  toApiParams: pageLabelsToApiParams,
  fromApiParams: pageLabelsFromApiParams,
  operationType: "pageLabels",
  endpoint: ENDPOINT,
  defaultParameters,
});

export const usePageLabelsOperation = () => {
  const { t } = useTranslation();
  return useToolOperation<PageLabelsParameters>({
    ...pageLabelsOperationConfig,
    getErrorMessage: createStandardErrorHandler(
      t(
        "pageLabels.error.failed",
        "An error occurred while setting page labels.",
      ),
    ),
  });
};
