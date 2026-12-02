import { BaseParameters } from "@app/types/parameters";
import {
  useBaseParameters,
  BaseParametersHook,
} from "@app/hooks/tools/shared/useBaseParameters";
import {
  isNewLinkValid,
  isPageSelectionValid,
  type NewLinkRow,
} from "@app/utils/editLinks";

export interface EditLinksParameters extends BaseParameters {
  removeAll: boolean;
  /** Pages to clear of links, such as `1,3,5-9`; blank for none. */
  removeOnPages: string;
  /** Remove links whose web address contains this text; blank for none. */
  removeUrlContaining: string;
  /** Text to find in every link's web address; blank for no rewrite. */
  replaceFrom: string;
  replaceTo: string;
  newLinks: NewLinkRow[];
  linkPrintedUrls: boolean;
  /** Pages searched for printed web addresses; blank means every page. */
  linkPrintedUrlsOnPages: string;
}

export const defaultParameters: EditLinksParameters = {
  removeAll: false,
  removeOnPages: "",
  removeUrlContaining: "",
  replaceFrom: "",
  replaceTo: "",
  newLinks: [],
  linkPrintedUrls: false,
  linkPrintedUrlsOnPages: "",
};

export type EditLinksParametersHook = BaseParametersHook<EditLinksParameters>;

/** True when at least one change is asked for, matching the server's "choose a change" check. */
export function hasLinkChange(params: EditLinksParameters): boolean {
  return (
    params.removeAll ||
    params.removeOnPages.trim() !== "" ||
    params.removeUrlContaining.trim() !== "" ||
    params.replaceFrom !== "" ||
    params.newLinks.length > 0 ||
    params.linkPrintedUrls
  );
}

export function validateEditLinksParameters(
  params: EditLinksParameters,
): boolean {
  return (
    hasLinkChange(params) &&
    isPageSelectionValid(params.removeOnPages) &&
    isPageSelectionValid(params.linkPrintedUrlsOnPages) &&
    params.newLinks.every(isNewLinkValid)
  );
}

export const useEditLinksParameters = (): EditLinksParametersHook =>
  useBaseParameters({
    defaultParameters,
    endpointName: "edit-links",
    validateFn: validateEditLinksParameters,
  });
