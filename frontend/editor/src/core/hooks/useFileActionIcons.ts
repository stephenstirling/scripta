import type { IconName } from "@app/ui/Icon";

/** File action icons: a desktop program's Open, Save and Save as, not a website's upload and download arrows. */
export function useFileActionIcons(): {
  upload: IconName;
  download: IconName;
  saveAs: IconName | undefined;
} {
  return {
    upload: "folder-open",
    download: "save",
    saveAs: "file-pen",
  };
}
