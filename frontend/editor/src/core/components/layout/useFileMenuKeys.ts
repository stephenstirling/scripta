import { useEffect, useRef } from "react";
import {
  fileMenuShortcut,
  type FileMenuCommand,
} from "@app/components/layout/fileMenuShortcuts";

/**
 * Ctrl+N, Ctrl+S, Ctrl+Shift+S and Ctrl+P, caught before anything below the
 * window sees them: the viewer's own Ctrl+S only applies edits inside the app,
 * and WebView2 would print the whole window on Ctrl+P. Each key is taken even
 * while its command is unavailable, so it never falls through to those.
 */
export function useFileMenuKeys(
  run: (command: FileMenuCommand) => void,
  leaveSave: boolean,
) {
  const latest = useRef({ run, leaveSave });
  latest.current = { run, leaveSave };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const command = fileMenuShortcut(event);
      if (!command || (command === "save" && latest.current.leaveSave)) return;
      event.preventDefault();
      event.stopPropagation();
      latest.current.run(command);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
}
