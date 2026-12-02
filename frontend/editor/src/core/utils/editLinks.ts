/** The link changes the Edit links tool sends. Mirrors the server's rules in LinkEditor. */

export type NewLinkTarget = "url" | "page";

export interface NewLinkRow {
  /** Only for list keys and focus; never sent. */
  id: number;
  /** Page the link sits on, counting from 1. */
  page: number;
  /** Points from the left edge of the page. */
  x: number;
  /** Points from the top edge of the page. */
  y: number;
  width: number;
  height: number;
  target: NewLinkTarget;
  url: string;
  /** Page the link jumps to, counting from 1; used when {@link target} is "page". */
  targetPage: number;
}

export const newLinkRow = (id: number): NewLinkRow => ({
  id,
  page: 1,
  x: 72,
  y: 72,
  width: 200,
  height: 18,
  target: "url",
  url: "",
  targetPage: 1,
});

/** The JSON the server reads for one new link: a web address or a target page, never both. */
export function serializeNewLinks(rows: NewLinkRow[]): string | undefined {
  if (rows.length === 0) return undefined;
  return JSON.stringify(
    rows.map((row) => ({
      page: row.page,
      x: row.x,
      y: row.y,
      width: row.width,
      height: row.height,
      ...(row.target === "url"
        ? { url: row.url.trim() }
        : { targetPage: row.targetPage }),
    })),
  );
}

export function isNewLinkValid(row: NewLinkRow): boolean {
  const sized =
    Number.isFinite(row.x) &&
    Number.isFinite(row.y) &&
    row.x >= 0 &&
    row.y >= 0 &&
    row.width > 0 &&
    row.height > 0;
  const target =
    row.target === "url" ? row.url.trim().length > 0 : row.targetPage >= 1;
  return sized && row.page >= 1 && target;
}

/** A page selection such as `1,3,5-9` or `all`; blank is allowed and means "none" or "every page" by field. */
const PAGE_SELECTION =
  /^\s*(all|\d+(\s*-\s*\d+)?)(\s*,\s*(all|\d+(\s*-\s*\d+)?))*\s*$/i;

export function isPageSelectionValid(selection: string): boolean {
  return selection.trim() === "" || PAGE_SELECTION.test(selection);
}
