import apiClient from "@app/services/apiClient";

/**
 * Spelling, grammar and style checks from the server (LanguageTool, run locally there). English only:
 * for other languages {@link checkTexts} answers `supported: false`, and the browser's own spell
 * checker still underlines misspellings as people type.
 *
 * Contract with ProofreadingController (`POST /api/v1/proofread/check`), which must stay in step.
 */
export type IssueKind = "SPELLING" | "GRAMMAR" | "STYLE";

export interface ProofreadIssue {
  /** UTF-16 offset into the checked text, as JavaScript strings count. */
  offset: number;
  length: number;
  kind: IssueKind;
  message: string;
  /** Best first; may be empty when the checker knows something is wrong but not the fix. */
  replacements: string[];
  ruleId: string;
}

export interface CheckResult {
  supported: boolean;
  /** Each text's issues, in the order the texts were sent; empty when unsupported. */
  results: ProofreadIssue[][];
}

export async function checkTexts(texts: string[], language = "auto"): Promise<CheckResult> {
  const { data } = await apiClient.post<CheckResult>(
    "/api/v1/proofread/check",
    { language, texts },
    { suppressErrorToast: true },
  );
  return data;
}

/** The text with one issue's span replaced. */
export function applyReplacement(text: string, issue: Pick<ProofreadIssue, "offset" | "length">, replacement: string): string {
  return text.slice(0, issue.offset) + replacement + text.slice(issue.offset + issue.length);
}

/** The issue's span with a little surrounding text, for showing where it is. */
export function issueContext(
  text: string,
  issue: Pick<ProofreadIssue, "offset" | "length">,
  around = 24,
): { before: string; flagged: string; after: string } {
  const start = Math.max(0, issue.offset - around);
  const end = Math.min(text.length, issue.offset + issue.length + around);
  return {
    before: (start > 0 ? "…" : "") + text.slice(start, issue.offset),
    flagged: text.slice(issue.offset, issue.offset + issue.length),
    after: text.slice(issue.offset + issue.length, end) + (end < text.length ? "…" : ""),
  };
}
