import { BaseParameters } from "@app/types/parameters";
import {
  useBaseParameters,
  BaseParametersHook,
} from "@app/hooks/tools/shared/useBaseParameters";

export type AccessibilityProfile = "ua1" | "ua2";

export interface AccessibilityReportParameters extends BaseParameters {
  profile: AccessibilityProfile;
}

export const defaultParameters: AccessibilityReportParameters = {
  profile: "ua1",
};

export type AccessibilityReportParametersHook =
  BaseParametersHook<AccessibilityReportParameters>;

export const useAccessibilityReportParameters =
  (): AccessibilityReportParametersHook => {
    return useBaseParameters({
      defaultParameters,
      endpointName: "accessibility-report",
    });
  };
