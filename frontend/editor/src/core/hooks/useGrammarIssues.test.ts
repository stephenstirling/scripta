import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useGrammarIssues } from "@app/hooks/useGrammarIssues";
import * as proofreading from "@app/services/proofreading";

const grammar = { offset: 4, length: 2, kind: "GRAMMAR" as const, message: "Agreement", replacements: ["goes"], ruleId: "R1" };
const spelling = { ...grammar, offset: 7, kind: "SPELLING" as const, ruleId: "R2" };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useGrammarIssues", () => {
  it("checks after a pause and leaves spelling to the browser", async () => {
    vi.useFakeTimers();
    const check = vi.spyOn(proofreading, "checkTexts").mockResolvedValue({ supported: true, results: [[grammar, spelling]] });
    const { result } = renderHook(() => useGrammarIssues("She go too work."));
    expect(check).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(check).toHaveBeenCalledWith(["She go too work."]);
    expect(result.current).toEqual([grammar]);
  });

  it("shows nothing for short text, a disabled field, or an unsupported language", async () => {
    vi.useFakeTimers();
    const check = vi.spyOn(proofreading, "checkTexts").mockResolvedValue({ supported: false, results: [] });
    const short = renderHook(() => useGrammarIssues("Hi"));
    const off = renderHook(() => useGrammarIssues("A longer sentence here.", false));
    const other = renderHook(() => useGrammarIssues("Ein längerer Satz hier."));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(check).toHaveBeenCalledTimes(1);
    expect(short.result.current).toEqual([]);
    expect(off.result.current).toEqual([]);
    expect(other.result.current).toEqual([]);
  });
});
