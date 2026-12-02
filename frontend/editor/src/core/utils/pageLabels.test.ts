import { describe, expect, test } from "vitest";
import {
  formatLabel,
  parseRanges,
  previewLabels,
  previewPageCount,
  serializeRanges,
  toLetters,
  toRoman,
  validateRanges,
  type LabelRange,
} from "@app/utils/pageLabels";

const range = (
  over: Partial<LabelRange> & { startPage: number },
): LabelRange => ({
  id: over.startPage,
  style: "DECIMAL",
  prefix: "",
  startValue: 1,
  ...over,
});

describe("numerals", () => {
  test("roman", () => {
    expect([1, 4, 9, 14, 40, 90, 1994].map(toRoman)).toEqual([
      "I",
      "IV",
      "IX",
      "XIV",
      "XL",
      "XC",
      "MCMXCIV",
    ]);
  });

  test("letters repeat instead of carrying", () => {
    expect([1, 26, 27, 28, 52, 53].map(toLetters)).toEqual([
      "A",
      "Z",
      "AA",
      "BB",
      "ZZ",
      "AAA",
    ]);
  });
});

describe("formatLabel", () => {
  test("each style", () => {
    expect(formatLabel("DECIMAL", "A-", 3)).toBe("A-3");
    expect(formatLabel("LOWER_ROMAN", "", 4)).toBe("iv");
    expect(formatLabel("UPPER_ROMAN", "", 4)).toBe("IV");
    expect(formatLabel("LOWER_LETTERS", "", 2)).toBe("b");
    expect(formatLabel("UPPER_LETTERS", "", 27)).toBe("AA");
    expect(formatLabel("NONE", "Cover", 9)).toBe("Cover");
  });
});

describe("previewLabels", () => {
  test("front matter in roman, then arabic from 1", () => {
    const ranges = [
      range({ startPage: 1, style: "LOWER_ROMAN" }),
      range({ startPage: 4 }),
    ];
    expect(previewLabels(ranges, 6)).toEqual(["i", "ii", "iii", "1", "2", "3"]);
  });

  test("prefix and start value", () => {
    const ranges = [
      range({ startPage: 1, prefix: "A-" }),
      range({ startPage: 3, prefix: "B-", startValue: 10 }),
    ];
    expect(previewLabels(ranges, 4)).toEqual(["A-1", "A-2", "B-10", "B-11"]);
  });

  test("pages before the first range stay decimal, like the server", () => {
    expect(
      previewLabels([range({ startPage: 3, style: "LOWER_ROMAN" })], 5),
    ).toEqual(["1", "2", "i", "ii", "iii"]);
  });

  test("ranges are applied in page order whatever order they are listed in", () => {
    const ranges = [
      range({ startPage: 3 }),
      range({ startPage: 1, style: "LOWER_ROMAN" }),
    ];
    expect(previewLabels(ranges, 4)).toEqual(["i", "ii", "1", "2"]);
  });

  test("preview length covers the last range and stays capped", () => {
    expect(previewPageCount([range({ startPage: 1 })])).toBe(3);
    expect(previewPageCount([range({ startPage: 5 })])).toBe(7);
    expect(previewPageCount([range({ startPage: 500 })])).toBe(24);
  });
});

describe("validateRanges", () => {
  test("needs at least one range", () => {
    expect(validateRanges([])).toBe(false);
    expect(validateRanges([range({ startPage: 1 })])).toBe(true);
  });

  test("rejects a repeated start page, a start below 1 and a start value below 1", () => {
    expect(
      validateRanges([range({ startPage: 2 }), range({ startPage: 2 })]),
    ).toBe(false);
    expect(validateRanges([range({ startPage: 0 })])).toBe(false);
    expect(validateRanges([range({ startPage: 1, startValue: 0 })])).toBe(
      false,
    );
    expect(validateRanges([range({ startPage: 1.5 })])).toBe(false);
  });
});

describe("request field", () => {
  test("serializes in page order and leaves out the list key", () => {
    const json = serializeRanges([
      range({ startPage: 4 }),
      range({ startPage: 1, style: "LOWER_ROMAN" }),
    ]);
    expect(JSON.parse(json)).toEqual([
      { startPage: 1, style: "LOWER_ROMAN", prefix: "", startValue: 1 },
      { startPage: 4, style: "DECIMAL", prefix: "", startValue: 1 },
    ]);
  });

  test("round-trips", () => {
    const ranges = [
      range({ startPage: 1, style: "UPPER_ROMAN", prefix: "P", startValue: 2 }),
    ];
    expect(parseRanges(serializeRanges(ranges))).toEqual([
      { ...ranges[0], id: 1 },
    ]);
  });

  test("unreadable input gives no ranges", () => {
    expect(parseRanges(undefined)).toEqual([]);
    expect(parseRanges("nope")).toEqual([]);
    expect(parseRanges('{"a":1}')).toEqual([]);
    expect(parseRanges('[{"style":"DECIMAL"}]')).toEqual([]);
  });

  test("an unknown style falls back to decimal", () => {
    expect(parseRanges('[{"startPage":1,"style":"WINGDINGS"}]')[0].style).toBe(
      "DECIMAL",
    );
  });
});
