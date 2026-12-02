import { describe, expect, it } from "vitest";
import {
  isNewLinkValid,
  isPageSelectionValid,
  newLinkRow,
  serializeNewLinks,
} from "@app/utils/editLinks";

describe("serializeNewLinks", () => {
  it("sends nothing when there are no rows", () => {
    expect(serializeNewLinks([])).toBeUndefined();
  });

  it("sends a web address without a target page", () => {
    const row = { ...newLinkRow(1), url: "  https://example.com " };
    expect(JSON.parse(serializeNewLinks([row])!)).toEqual([
      {
        page: 1,
        x: 72,
        y: 72,
        width: 200,
        height: 18,
        url: "https://example.com",
      },
    ]);
  });

  it("sends a target page without a web address", () => {
    const row = {
      ...newLinkRow(1),
      target: "page" as const,
      targetPage: 4,
      url: "ignored",
    };
    expect(JSON.parse(serializeNewLinks([row])!)).toEqual([
      { page: 1, x: 72, y: 72, width: 200, height: 18, targetPage: 4 },
    ]);
  });
});

describe("isNewLinkValid", () => {
  it("needs a web address for a web link", () => {
    expect(isNewLinkValid(newLinkRow(1))).toBe(false);
    expect(isNewLinkValid({ ...newLinkRow(1), url: "https://a.example" })).toBe(
      true,
    );
  });

  it("needs a target page for a page link", () => {
    const row = { ...newLinkRow(1), target: "page" as const };
    expect(isNewLinkValid(row)).toBe(true);
    expect(isNewLinkValid({ ...row, targetPage: 0 })).toBe(false);
  });

  it("needs an area above zero and a position on the page", () => {
    const row = { ...newLinkRow(1), url: "https://a.example" };
    expect(isNewLinkValid({ ...row, width: 0 })).toBe(false);
    expect(isNewLinkValid({ ...row, height: -1 })).toBe(false);
    expect(isNewLinkValid({ ...row, x: -5 })).toBe(false);
    expect(isNewLinkValid({ ...row, page: 0 })).toBe(false);
  });
});

describe("isPageSelectionValid", () => {
  it("accepts blank, lists, ranges and all", () => {
    for (const ok of ["", "  ", "3", "1,3,5-9", "1 - 3, 7", "all", "ALL"]) {
      expect(isPageSelectionValid(ok), ok).toBe(true);
    }
  });

  it("rejects anything else", () => {
    for (const bad of ["a", "1,", "-3", "1-", "1;2", "2n+1"]) {
      expect(isPageSelectionValid(bad), bad).toBe(false);
    }
  });
});
