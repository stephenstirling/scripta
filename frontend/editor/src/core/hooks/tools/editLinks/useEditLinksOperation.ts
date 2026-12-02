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
import { serializeNewLinks } from "@app/utils/editLinks";
import {
  validateEditLinksParameters,
  EditLinksParameters,
  defaultParameters,
} from "@app/hooks/tools/editLinks/useEditLinksParameters";

const ENDPOINT = "/api/v1/misc/edit-links" satisfies ToolEndpoint;
type EditLinksApiParams = ToolApiParams[typeof ENDPOINT];

// Blank text fields are left out so the server sees "not asked" rather than an empty rule.
const orUndefined = (text: string): string | undefined =>
  text.trim() === "" ? undefined : text.trim();

export const editLinksToApiParams = (
  parameters: EditLinksParameters,
): EditLinksApiParams => ({
  removeAll: parameters.removeAll,
  removeOnPages: orUndefined(parameters.removeOnPages),
  removeUrlContaining: orUndefined(parameters.removeUrlContaining),
  replaceFrom:
    parameters.replaceFrom === "" ? undefined : parameters.replaceFrom,
  replaceTo: parameters.replaceFrom === "" ? undefined : parameters.replaceTo,
  newLinks: serializeNewLinks(parameters.newLinks),
  linkPrintedUrls: parameters.linkPrintedUrls,
  linkPrintedUrlsOnPages: parameters.linkPrintedUrls
    ? orUndefined(parameters.linkPrintedUrlsOnPages)
    : undefined,
});

// Saved requests carry the new links as JSON for the server; they are not rebuilt into editable rows.
export const editLinksFromApiParams = (
  apiParams: EditLinksApiParams,
): Partial<EditLinksParameters> => ({
  removeAll: apiParams.removeAll ?? defaultParameters.removeAll,
  removeOnPages: apiParams.removeOnPages ?? defaultParameters.removeOnPages,
  removeUrlContaining:
    apiParams.removeUrlContaining ?? defaultParameters.removeUrlContaining,
  replaceFrom: apiParams.replaceFrom ?? defaultParameters.replaceFrom,
  replaceTo: apiParams.replaceTo ?? defaultParameters.replaceTo,
  linkPrintedUrls:
    apiParams.linkPrintedUrls ?? defaultParameters.linkPrintedUrls,
  linkPrintedUrlsOnPages:
    apiParams.linkPrintedUrlsOnPages ??
    defaultParameters.linkPrintedUrlsOnPages,
});

export const buildEditLinksFormData = (
  parameters: EditLinksParameters,
  file: File,
): FormData =>
  objectToFormData(editLinksToApiParams(parameters), { fileInput: file });

export const editLinksOperationConfig = defineSingleFileTool({
  validateParams: validateEditLinksParameters,
  buildFormData: buildEditLinksFormData,
  toApiParams: editLinksToApiParams,
  fromApiParams: editLinksFromApiParams,
  operationType: "editLinks",
  endpoint: ENDPOINT,
  defaultParameters,
});

export const useEditLinksOperation = () => {
  const { t } = useTranslation();
  return useToolOperation<EditLinksParameters>({
    ...editLinksOperationConfig,
    getErrorMessage: createStandardErrorHandler(
      t("editLinks.error.failed", "An error occurred while editing links."),
    ),
  });
};
