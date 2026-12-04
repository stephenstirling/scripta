import i18n from "i18next";
import { notifyHost } from "@app/services/hostWindow";

/** Tells the person a run of a tool finished, through the window hosting the page if it can. */
export async function notifyPdfProcessingComplete(fileCount: number): Promise<void> {
  notifyHost(
    i18n.t("hostNotifications.doneTitle", "Scripta finished"),
    i18n.t("hostNotifications.doneBody", { count: fileCount }),
  );
}

/** Tells the person a run of a tool failed, through the window hosting the page if it can. */
export function notifyPdfProcessingFailed(message: string): void {
  notifyHost(i18n.t("hostNotifications.failedTitle", "Scripta couldn't finish"), message);
}
