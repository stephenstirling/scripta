import { describe, expect, it } from "vitest";
import {
  defaultParameters,
  isValidLanguageTag,
  validateAccessibilityBasicsParameters,
} from "@app/hooks/tools/accessibilityBasics/useAccessibilityBasicsParameters";

describe("isValidLanguageTag", () => {
  it.each(["en", "en-US", "zh-Hans-CN", "fil", " fr-CA "])(
    "accepts %j",
    (tag) => {
      expect(isValidLanguageTag(tag)).toBe(true);
    },
  );

  it.each(["", "english", "e", "en_US", "en-", "12", "en US"])(
    "rejects %j",
    (tag) => {
      expect(isValidLanguageTag(tag)).toBe(false);
    },
  );
});

describe("validateAccessibilityBasicsParameters", () => {
  it("accepts the defaults, which switch on both viewer fixes", () => {
    expect(validateAccessibilityBasicsParameters(defaultParameters)).toBe(true);
  });

  it("needs something to change", () => {
    expect(
      validateAccessibilityBasicsParameters({
        ...defaultParameters,
        showTitle: false,
        tabOrder: false,
      }),
    ).toBe(false);
  });

  it("is satisfied by a language or a title alone", () => {
    const nothingElse = {
      ...defaultParameters,
      showTitle: false,
      tabOrder: false,
    };
    expect(
      validateAccessibilityBasicsParameters({ ...nothingElse, language: "fr" }),
    ).toBe(true);
    expect(
      validateAccessibilityBasicsParameters({
        ...nothingElse,
        title: "Report",
      }),
    ).toBe(true);
  });

  it("refuses a language that is not a tag, even when other fixes are on", () => {
    expect(
      validateAccessibilityBasicsParameters({
        ...defaultParameters,
        language: "english",
      }),
    ).toBe(false);
  });

  it("ignores blank text around an otherwise valid language", () => {
    expect(
      validateAccessibilityBasicsParameters({
        ...defaultParameters,
        language: " en-GB ",
      }),
    ).toBe(true);
  });
});
