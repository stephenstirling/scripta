import { useEffect, useState } from "react";
import { askHostUpdateSource } from "@app/services/hostWindow";
import { webViewHost } from "@app/services/webViewHost";

export type UpdateSource = { kind: "pending" } | { kind: "self" } | { kind: "integra"; canOpenIntegra: boolean };

/**
 * Who keeps Scripta up to date: Scripta itself (its own update check), or Integra when Integra installed it.
 * In a browser this is "self" straight away; in the Scripta window it is "pending" until the window answers,
 * and update checks wait for it so an Integra-managed copy never shows its own update prompt.
 */
export function useHostUpdateSource(): UpdateSource {
  const [source, setSource] = useState<UpdateSource>(() => (webViewHost() ? { kind: "pending" } : { kind: "self" }));

  useEffect(() => {
    const asking = askHostUpdateSource();
    if (!asking) {
      setSource({ kind: "self" });
      return;
    }
    let current = true;
    void asking.then((answer) => {
      if (!current) return;
      setSource(answer.integra ? { kind: "integra", canOpenIntegra: answer.canOpenIntegra } : { kind: "self" });
    });
    return () => {
      current = false;
    };
  }, []);

  return source;
}
