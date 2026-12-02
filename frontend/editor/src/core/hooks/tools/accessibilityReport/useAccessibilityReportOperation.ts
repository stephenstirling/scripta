import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import apiClient from "@app/services/apiClient";
import { ToolOperationHook } from "@app/hooks/tools/shared/useToolOperation";
import type { ScriptaFile } from "@app/types/fileContext";
import { extractErrorMessage } from "@app/utils/toolErrorHandler";
import type {
  AccessibilityReportData,
  AccessibilityReportEntry,
} from "@app/types/accessibilityReport";
import type { AccessibilityReportParameters } from "@app/hooks/tools/accessibilityReport/useAccessibilityReportParameters";

export interface AccessibilityReportOperationHook extends ToolOperationHook<AccessibilityReportParameters> {
  results: AccessibilityReportEntry[];
}

const ENDPOINT = "/api/v1/security/accessibility-report";

/**
 * Checks each selected file in turn and keeps one entry per file. The report is read, not a
 * file, so nothing is added to the workspace and there is nothing to undo or download.
 */
export const useAccessibilityReportOperation =
  (): AccessibilityReportOperationHook => {
    const { t } = useTranslation();
    const [isLoading, setIsLoading] = useState(false);
    const [status, setStatus] = useState("");
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [results, setResults] = useState<AccessibilityReportEntry[]>([]);
    const cancelRequested = useRef(false);

    const resetResults = useCallback(() => {
      cancelRequested.current = false;
      setResults([]);
      setStatus("");
      setErrorMessage(null);
    }, []);

    const clearError = useCallback(() => {
      setErrorMessage(null);
    }, []);

    const executeOperation = useCallback(
      async (
        params: AccessibilityReportParameters,
        selectedFiles: ScriptaFile[],
      ) => {
        if (selectedFiles.length === 0) {
          setErrorMessage(t("noFileSelected", "No files selected"));
          return;
        }

        cancelRequested.current = false;
        setIsLoading(true);
        setStatus(
          t("accessibilityReport.processing", "Checking accessibility..."),
        );
        setErrorMessage(null);
        setResults([]);

        try {
          const entries: AccessibilityReportEntry[] = [];
          for (const file of selectedFiles) {
            if (cancelRequested.current) break;

            const formData = new FormData();
            formData.append("fileInput", file);
            formData.append("profile", params.profile);

            try {
              const response = await apiClient.post<AccessibilityReportData>(
                ENDPOINT,
                formData,
              );
              entries.push({
                fileId: file.fileId,
                fileName: file.name,
                report: response.data,
                error: null,
              });
            } catch (error) {
              entries.push({
                fileId: file.fileId,
                fileName: file.name,
                report: null,
                error: extractErrorMessage(error),
              });
            }
          }

          if (!cancelRequested.current) {
            setResults(entries);
            if (entries.length > 0 && entries.every((entry) => entry.error)) {
              setErrorMessage(
                t(
                  "accessibilityReport.error.allFailed",
                  "Unable to check the selected files.",
                ),
              );
            }
            setStatus(
              t("accessibilityReport.status.complete", "Check complete"),
            );
          }
        } catch (error) {
          console.error("[accessibilityReport] unexpected failure", error);
          setErrorMessage(
            t(
              "accessibilityReport.error.unexpected",
              "Unexpected error during the check.",
            ),
          );
        } finally {
          setIsLoading(false);
        }
      },
      [t],
    );

    const cancelOperation = useCallback(() => {
      if (isLoading) {
        cancelRequested.current = true;
        setIsLoading(false);
        setStatus(t("operationCancelled", "Operation cancelled"));
      }
    }, [isLoading, t]);

    const undoOperation = useCallback(async () => {
      resetResults();
    }, [resetResults]);

    return useMemo<AccessibilityReportOperationHook>(
      () => ({
        files: [],
        thumbnails: [],
        isGeneratingThumbnails: false,
        downloadUrl: null,
        downloadFilename: "",
        isLoading,
        status,
        errorMessage,
        progress: null,
        executeOperation,
        resetResults,
        clearError,
        cancelOperation,
        undoOperation,
        results,
      }),
      [
        cancelOperation,
        clearError,
        errorMessage,
        executeOperation,
        isLoading,
        resetResults,
        results,
        status,
        undoOperation,
      ],
    );
  };
