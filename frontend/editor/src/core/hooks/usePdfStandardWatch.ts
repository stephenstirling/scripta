import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAllFiles, useFileSelection } from "@app/contexts/FileContext";
import { useToolWorkflowActions } from "@app/contexts/ToolWorkflowContext";
import { alert } from "@app/components/toast";
import { readPdfStandard, type PdfStandard } from "@app/services/pdfStandard";
import { requestConvertPreset } from "@app/services/convertPreset";

/**
 * Notices when a PDF that claimed PDF/A, PDF/X or PDF/E is changed, since an edit can quietly
 * break the standard, and offers to make it again where Scripta can (Convert, preset). Each
 * document's standard is read once, when it is added; one notice per document until it is
 * converted again.
 */
export function usePdfStandardWatch() {
  const { t } = useTranslation();
  const { files, fileStubs } = useAllFiles();
  const { setSelectedFiles } = useFileSelection();
  const { handleToolSelect } = useToolWorkflowActions();
  // By lineage root: undefined = not read yet, null = no standard.
  const standards = useRef(new Map<string, PdfStandard | null>());
  const warned = useRef(new Set<string>());
  // A completed async metadata read must re-run the scan: an edit can arrive while it is pending.
  const [readRevision, setReadRevision] = useState(0);

  useEffect(() => {
    for (const stub of fileStubs) {
      const root = stub.originalFileId || stub.id;
      if (!stub.parentFileId) {
        if (standards.current.has(root)) continue;
        const file = files.find((candidate) => candidate.fileId === stub.id);
        if (!file || !file.name.toLowerCase().endsWith(".pdf")) continue;
        standards.current.set(root, null);
        void readPdfStandard(file)
          .then((standard) => {
            standards.current.set(root, standard);
            setReadRevision((revision) => revision + 1);
          })
          .catch(() => {
            standards.current.set(root, null);
          });
        continue;
      }

      const standard = standards.current.get(root);
      if (!standard) continue;
      if (stub.toolHistory?.at(-1)?.toolId === "convert") {
        warned.current.delete(root);
        continue;
      }
      if (warned.current.has(root)) continue;
      warned.current.add(root);

      const convertTo = standard.convertTo;
      alert({
        alertType: "warning",
        title: t("pdfStandard.editedTitle", "{{name}} was a {{standard}} file", {
          name: stub.name,
          standard: standard.label,
        }),
        body: convertTo
          ? t(
              "pdfStandard.editedBody",
              "Your change may mean it no longer meets {{standard}}. Make it {{standard}} again before you share or archive it.",
              { standard: standard.label },
            )
          : t(
              "pdfStandard.editedBodyCannotRemake",
              "Your change may mean it no longer meets {{standard}}, and Scripta can't check or make {{standard}}.",
              { standard: standard.label },
            ),
        buttonText: convertTo
          ? t("pdfStandard.remake", "Make it {{standard}} again", { standard: standard.label })
          : undefined,
        buttonCallback: convertTo
          ? () => {
              setSelectedFiles([stub.id]);
              requestConvertPreset(convertTo);
              handleToolSelect("convert");
            }
          : undefined,
        isPersistentPopup: true,
        expandable: false,
      });
    }
  }, [fileStubs, files, setSelectedFiles, handleToolSelect, t, readRevision]);
}
