import { BaseParameters } from "@app/types/parameters";
import {
  useBaseParameters,
  BaseParametersHook,
} from "@app/hooks/tools/shared/useBaseParameters";
import { validateRanges, type LabelRange } from "@app/utils/pageLabels";

export interface PageLabelsParameters extends BaseParameters {
  ranges: LabelRange[];
  /** Remove every label instead of setting them; the ranges are then ignored. */
  clear: boolean;
}

export const defaultParameters: PageLabelsParameters = {
  ranges: [
    { id: 1, startPage: 1, style: "DECIMAL", prefix: "", startValue: 1 },
  ],
  clear: false,
};

export type PageLabelsParametersHook = BaseParametersHook<PageLabelsParameters>;

export function validatePageLabelsParameters(
  params: PageLabelsParameters,
): boolean {
  return params.clear || validateRanges(params.ranges);
}

export const usePageLabelsParameters = (): PageLabelsParametersHook =>
  useBaseParameters({
    defaultParameters,
    endpointName: "page-labels",
    validateFn: validatePageLabelsParameters,
  });
