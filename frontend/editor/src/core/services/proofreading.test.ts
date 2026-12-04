import { describe, expect, it } from "vitest";
import { applyReplacement, issueContext } from "@app/services/proofreading";

describe("proofreading helpers", () => {
  const text = "She go to work every day.";
  const issue = { offset: 4, length: 2 };

  it("replaces only the flagged span", () => {
    expect(applyReplacement(text, issue, "goes")).toBe("She goes to work every day.");
    expect(applyReplacement(text, issue, "")).toBe("She  to work every day.");
  });

  it("shows the flagged span with surrounding text, marking cuts", () => {
    expect(issueContext(text, issue, 4)).toEqual({ before: "She ", flagged: "go", after: " to …" });
    expect(issueContext(text, { offset: 21, length: 3 }, 4)).toEqual({
      before: "…ery ",
      flagged: "day",
      after: ".",
    });
  });
});
