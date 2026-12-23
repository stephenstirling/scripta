import { useEffect } from "react";
import { alert } from "@app/components/toast";
import { webViewHost } from "@app/services/webViewHost";
import { showSavedToast } from "@app/components/shared/saving/savedToast";
import { useSaveProblemText } from "@app/components/shared/saving/SaveProblemDialog";
import type { SaveRefusal } from "@app/services/hostSave";

/**
 * Reports what the launcher saved from a download the page started directly (an attachment, an exported report):
 * `{ type: "scripta.saved", path }` or `{ type: "scripta.saveFailed", name, reason }` (HostSave.cs).
 */
export function useHostSaveEvents(): void {
  const text = useSaveProblemText();
  useEffect(() => {
    const host = webViewHost();
    if (!host) return;
    const listener = (event: MessageEvent<unknown>) => {
      const message = event.data as {
        type?: unknown;
        path?: unknown;
        name?: unknown;
        reason?: unknown;
      } | null;
      if (message?.type === "scripta.saved" && typeof message.path === "string") {
        showSavedToast(message.path);
      } else if (message?.type === "scripta.saveFailed" && typeof message.name === "string") {
        alert({
          alertType: "error",
          title: text((message.reason as SaveRefusal) ?? "failed", message.name),
          expandable: false,
          durationMs: 8000,
        });
      }
    };
    host.addEventListener("message", listener);
    return () => host.removeEventListener("message", listener);
  }, [text]);
}
