import { useTranslation } from "react-i18next";

/**
 * What file actions are called: a desktop program's words (Open, Save a copy), not a website's (Upload, Download)
 */
export function useFileActionTerminology() {
  const { t } = useTranslation();

  return {
    uploadFiles: t("fileUpload.uploadFiles", "Open files"),
    uploadFile: t("fileUpload.uploadFile", "Open file"),
    upload: t("fileUpload.upload", "Open"),
    dropFilesHere: t(
      "fileUpload.dropFilesHere",
      "Drop files here, or click Open",
    ),
    addFiles: t("landing.addFiles", "Add Files"),
    mobileUpload: t("landing.mobileUpload", "Upload from Mobile"),
    uploadFromComputer: t("landing.uploadFromComputer", "Open from computer"),
    download: t("download", "Save a copy…"),
    downloadAll: t("workbenchBar.downloadAll", "Save all…"),
    downloadSelected: t("fileManager.downloadSelected", "Save copies…"),
    downloadSelectedPages: t(
      "pageTracks.downloadSelectedPages",
      "Save selected pages…",
    ),
    downloadEachPage: t(
      "pageTracks.downloadEachPage",
      "Save each page as its own file…",
    ),
    downloadAsOneFile: t(
      "pageTracks.downloadAsOneFile",
      "Save as one file…",
    ),
    downloadUnavailable: t(
      "downloadUnavailable",
      "Saving isn't available for this item",
    ),
    noFilesInStorage: t(
      "fileUpload.noFilesInStorage",
      "No files yet. Open some files first.",
    ),
  };
}
