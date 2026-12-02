import { BaseParameters } from "@app/types/parameters";
import {
  useBaseParameters,
  BaseParametersHook,
} from "@app/hooks/tools/shared/useBaseParameters";

export interface AccessibilityBasicsParameters extends BaseParameters {
  /** A BCP 47 tag such as en-US; empty keeps the file's current language. */
  language: string;
  /** Empty keeps the file's current title. */
  title: string;
  showTitle: boolean;
  tabOrder: boolean;
}

export const defaultParameters: AccessibilityBasicsParameters = {
  language: "",
  title: "",
  showTitle: true,
  tabOrder: true,
};

export type AccessibilityBasicsParametersHook =
  BaseParametersHook<AccessibilityBasicsParameters>;

/** A language, then optional subtags such as script and region. Matches the server's check. */
const LANGUAGE_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

export const isValidLanguageTag = (value: string): boolean =>
  LANGUAGE_TAG.test(value.trim());

/** Whether these parameters are complete enough to run: a valid language if one is given, and
 * at least one thing to change. Shared by the settings hook and the operation config. */
export function validateAccessibilityBasicsParameters(
  params: AccessibilityBasicsParameters,
): boolean {
  const language = params.language.trim();
  if (language !== "" && !isValidLanguageTag(language)) return false;
  return (
    language !== "" ||
    params.title.trim() !== "" ||
    params.showTitle ||
    params.tabOrder
  );
}

export const useAccessibilityBasicsParameters =
  (): AccessibilityBasicsParametersHook => {
    return useBaseParameters({
      defaultParameters,
      endpointName: "accessibility-basics",
      validateFn: validateAccessibilityBasicsParameters,
    });
  };
