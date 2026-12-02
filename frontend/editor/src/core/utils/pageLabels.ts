/** The numbering a PDF viewer shows beside each page. Mirrors the server's rules (ISO 32000-1 §12.4.2). */

export const LABEL_STYLES = [
  "DECIMAL",
  "LOWER_ROMAN",
  "UPPER_ROMAN",
  "LOWER_LETTERS",
  "UPPER_LETTERS",
  "NONE",
] as const;

export type LabelStyle = (typeof LABEL_STYLES)[number];

export interface LabelRange {
  /** Only for list keys and focus; never sent. */
  id: number;
  /** First page of the range, counting from 1. The range runs until the next one starts. */
  startPage: number;
  style: LabelStyle;
  prefix: string;
  /** The number the first page of the range shows. */
  startValue: number;
}

const ROMAN: [number, string][] = [
  [1000, "M"],
  [900, "CM"],
  [500, "D"],
  [400, "CD"],
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

export function toRoman(value: number): string {
  let rest = Math.max(1, Math.floor(value));
  let out = "";
  for (const [size, glyph] of ROMAN) {
    while (rest >= size) {
      out += glyph;
      rest -= size;
    }
  }
  return out;
}

/** A to Z, then AA to ZZ, then AAA: the letter repeats rather than carrying, as the PDF spec defines it. */
export function toLetters(value: number): string {
  const n = Math.max(1, Math.floor(value)) - 1;
  return String.fromCharCode(65 + (n % 26)).repeat(Math.floor(n / 26) + 1);
}

export function formatLabel(
  style: LabelStyle,
  prefix: string,
  value: number,
): string {
  switch (style) {
    case "DECIMAL":
      return `${prefix}${value}`;
    case "UPPER_ROMAN":
      return `${prefix}${toRoman(value)}`;
    case "LOWER_ROMAN":
      return `${prefix}${toRoman(value).toLowerCase()}`;
    case "UPPER_LETTERS":
      return `${prefix}${toLetters(value)}`;
    case "LOWER_LETTERS":
      return `${prefix}${toLetters(value).toLowerCase()}`;
    case "NONE":
      return prefix;
  }
}

const byStartPage = (a: LabelRange, b: LabelRange) => a.startPage - b.startPage;

/** The label of pages 1 to `pageCount`. Pages before the first range stay plain decimal, as on the server. */
export function previewLabels(
  ranges: LabelRange[],
  pageCount: number,
): string[] {
  const sorted = [...ranges].sort(byStartPage);
  const labels: string[] = [];
  for (let page = 1; page <= pageCount; page++) {
    let active: LabelRange | undefined;
    for (const range of sorted) {
      if (range.startPage <= page) active = range;
    }
    labels.push(
      active
        ? formatLabel(
            active.style,
            active.prefix,
            active.startValue + page - active.startPage,
          )
        : String(page),
    );
  }
  return labels;
}

/** How many pages to preview: enough to show the start of the last range, capped so the line stays short. */
export function previewPageCount(ranges: LabelRange[]): number {
  const last = Math.max(1, ...ranges.map((r) => r.startPage));
  return Math.min(24, last + 2);
}

export function validateRanges(ranges: LabelRange[]): boolean {
  if (ranges.length === 0) return false;
  const starts = new Set<number>();
  for (const range of ranges) {
    if (!Number.isInteger(range.startPage) || range.startPage < 1) return false;
    if (!Number.isInteger(range.startValue) || range.startValue < 1)
      return false;
    if (starts.has(range.startPage)) return false;
    starts.add(range.startPage);
  }
  return true;
}

/** The request's `ranges` field: a JSON array in page order. */
export function serializeRanges(ranges: LabelRange[]): string {
  return JSON.stringify(
    [...ranges].sort(byStartPage).map((r) => ({
      startPage: r.startPage,
      style: r.style,
      prefix: r.prefix,
      startValue: r.startValue,
    })),
  );
}

const isStyle = (value: unknown): value is LabelStyle =>
  typeof value === "string" &&
  (LABEL_STYLES as readonly string[]).includes(value);

/** Reads a request's `ranges` field back; anything unreadable gives an empty list. */
export function parseRanges(json: string | undefined): LabelRange[] {
  if (!json) return [];
  try {
    const raw: unknown = JSON.parse(json);
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((item, index): LabelRange[] => {
      if (typeof item !== "object" || item === null) return [];
      const r = item as Record<string, unknown>;
      if (typeof r.startPage !== "number") return [];
      return [
        {
          id: index + 1,
          startPage: r.startPage,
          style: isStyle(r.style) ? r.style : "DECIMAL",
          prefix: typeof r.prefix === "string" ? r.prefix : "",
          startValue: typeof r.startValue === "number" ? r.startValue : 1,
        },
      ];
    });
  } catch {
    return [];
  }
}
