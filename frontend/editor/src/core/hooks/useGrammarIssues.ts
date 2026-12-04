import { useEffect, useState } from "react";
import { checkTexts, type ProofreadIssue } from "@app/services/proofreading";

// Long enough that a check waits for a pause in typing rather than running on every key.
const PAUSE_MS = 700;
const MIN_LENGTH = 8;
const CACHE_LIMIT = 200;

const cache = new Map<string, ProofreadIssue[]>();

function remember(text: string, issues: ProofreadIssue[]) {
  cache.set(text, issues);
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

/**
 * Grammar and style issues in a piece of typed text, checked after a pause in typing. Spelling is
 * left out: the browser's spell checker already underlines it in the field. A failed or
 * unsupported check yields no issues, so a field never shows stale or invented advice.
 */
export function useGrammarIssues(text: string, enabled = true): ProofreadIssue[] {
  const [issues, setIssues] = useState<ProofreadIssue[]>(() => cache.get(text) ?? []);

  useEffect(() => {
    if (!enabled || text.trim().length < MIN_LENGTH) {
      setIssues([]);
      return;
    }
    const cached = cache.get(text);
    if (cached) {
      setIssues(cached);
      return;
    }
    // Offsets from the previous text would point at the wrong words.
    setIssues([]);
    let current = true;
    const timer = setTimeout(() => {
      checkTexts([text])
        .then(({ supported, results }) => {
          const found = supported ? (results[0] ?? []).filter((issue) => issue.kind !== "SPELLING") : [];
          remember(text, found);
          if (current) setIssues(found);
        })
        .catch(() => {
          if (current) setIssues([]);
        });
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text, enabled]);

  return issues;
}
