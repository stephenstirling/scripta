import { describe, expect, it } from "vitest";
import type {
  AccessibilityCheck,
  AccessibilityReportData,
} from "@app/types/accessibilityReport";
import {
  figuresByPage,
  hasFixableFailure,
} from "@app/utils/accessibilityReport";

const report = (checks: AccessibilityCheck[]): AccessibilityReportData => ({
  profile: "ua1",
  standardName: "PDF/UA-1",
  passed: false,
  compliant: false,
  summary: "",
  pageCount: 1,
  tagged: false,
  checks,
  totalFailures: 0,
  failedRuleCount: 0,
  ruleFailures: [],
  figureCount: 0,
  figuresNeedingDescription: [],
  manualChecks: [],
});

describe("figuresByPage", () => {
  it("counts undescribed figures per page, in page order", () => {
    expect(
      figuresByPage([
        { key: "4:0", page: 5 },
        { key: "1:0", page: 2 },
        { key: "1:1", page: 2 },
        { key: "1:2", page: 2 },
      ]),
    ).toEqual([
      { page: 2, count: 3 },
      { page: 5, count: 1 },
    ]);
  });

  it("puts figures on an unknown page (0) first", () => {
    expect(
      figuresByPage([
        { key: "0:0", page: 1 },
        { key: "?:0", page: 0 },
      ]),
    ).toEqual([
      { page: 0, count: 1 },
      { page: 1, count: 1 },
    ]);
  });

  it("has nothing to say when every figure is described", () => {
    expect(figuresByPage([])).toEqual([]);
  });
});

describe("hasFixableFailure", () => {
  it.each(["title", "displayTitle", "language"])(
    "offers the fix when %s failed",
    (id) => {
      expect(
        hasFixableFailure(report([{ id, title: id, status: "FAILED" }])),
      ).toBe(true);
    },
  );

  it("does not offer it for failures the basics cannot fix", () => {
    expect(
      hasFixableFailure(
        report([
          { id: "tagged", title: "Tagged", status: "FAILED" },
          { id: "figures", title: "Figures", status: "FAILED" },
        ]),
      ),
    ).toBe(false);
  });

  it("does not offer it when the fixable checks passed or warned", () => {
    expect(
      hasFixableFailure(
        report([
          { id: "title", title: "Title", status: "PASSED" },
          { id: "language", title: "Language", status: "WARNING" },
          { id: "displayTitle", title: "Show title", status: "SKIPPED" },
        ]),
      ),
    ).toBe(false);
  });
});
