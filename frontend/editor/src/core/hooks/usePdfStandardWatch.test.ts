import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAllFiles, useFileSelection } from "@app/contexts/FileContext";
import { useToolWorkflowActions } from "@app/contexts/ToolWorkflowContext";
import { alert } from "@app/components/toast";
import { readPdfStandard } from "@app/services/pdfStandard";
import { usePdfStandardWatch } from "@app/hooks/usePdfStandardWatch";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string, values?: Record<string, string>) =>
      Object.entries(values ?? {}).reduce(
        (result, [key, value]) => result.replaceAll(`{{${key}}}`, value),
        fallback,
      ),
  }),
}));
vi.mock("@app/contexts/FileContext", () => ({
  useAllFiles: vi.fn(),
  useFileSelection: vi.fn(),
}));
vi.mock("@app/contexts/ToolWorkflowContext", () => ({
  useToolWorkflowActions: vi.fn(),
}));
vi.mock("@app/components/toast", () => ({ alert: vi.fn() }));
vi.mock("@app/services/pdfStandard", () => ({ readPdfStandard: vi.fn() }));
vi.mock("@app/services/convertPreset", () => ({ requestConvertPreset: vi.fn() }));

describe("usePdfStandardWatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAllFiles).mockReturnValue({
      files: [{ fileId: "root", name: "original.pdf" }],
      fileStubs: [
        { id: "root", originalFileId: null, parentFileId: null, name: "original.pdf" },
        {
          id: "edited",
          originalFileId: "root",
          parentFileId: "root",
          name: "edited.pdf",
          toolHistory: [{ toolId: "annotate" }],
        },
      ],
    } as never);
    vi.mocked(useFileSelection).mockReturnValue({ setSelectedFiles: vi.fn() } as never);
    vi.mocked(useToolWorkflowActions).mockReturnValue({ handleToolSelect: vi.fn() } as never);
  });

  it("rechecks edits that arrive before the original PDF metadata read completes", async () => {
    let resolveRead!: (value: {
      label: string;
      convertTo: { toExtension: "pdfx"; outputFormat: string };
    }) => void;
    vi.mocked(readPdfStandard).mockReturnValue(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );

    renderHook(() => usePdfStandardWatch());
    expect(alert).not.toHaveBeenCalled();

    await act(async () => {
      resolveRead({
        label: "PDF/X-3",
        convertTo: { toExtension: "pdfx", outputFormat: "pdfx-3" },
      });
    });

    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(alert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "edited.pdf was a PDF/X-3 file",
        buttonText: "Make it PDF/X-3 again",
      }),
    );
  });
});
