import { useId } from "react";
import { Stack, Text, Select } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { ConvertParameters } from "@app/hooks/tools/convert/useConvertParameters";
import { ScriptaFile } from "@app/types/fileContext";
import { Z_INDEX_AUTOMATE_DROPDOWN } from "@app/styles/zIndex";

interface ConvertToPdfxSettingsProps {
  parameters: ConvertParameters;
  onParameterChange: <K extends keyof ConvertParameters>(key: K, value: ConvertParameters[K]) => void;
  selectedFiles: ScriptaFile[];
  disabled?: boolean;
}

/** The PDF/X part a print shop asks for. The values are the backend's outputFormat tokens. */
const PDFX_FORMATS = [
  { value: "pdfx-1a", label: "PDF/X-1a" },
  { value: "pdfx-3", label: "PDF/X-3" },
  { value: "pdfx-4", label: "PDF/X-4" },
];

const ConvertToPdfxSettings = ({ parameters, onParameterChange, disabled = false }: ConvertToPdfxSettingsProps) => {
  const { t } = useTranslation();
  const outputFormatLabelId = useId();
  const selected = PDFX_FORMATS.some((format) => format.value === parameters.pdfxOptions.outputFormat)
    ? parameters.pdfxOptions.outputFormat
    : "pdfx-3";

  return (
    <Stack gap="xs" data-testid="pdfx-settings">
      <Text id={outputFormatLabelId} size="xs" fw={500}>
        {t("convert.outputFormat", "Output Format")}:
      </Text>
      <Select
        aria-labelledby={outputFormatLabelId}
        value={selected}
        onChange={(value) =>
          onParameterChange("pdfxOptions", {
            ...parameters.pdfxOptions,
            outputFormat: value || "pdfx-3",
          })
        }
        data={PDFX_FORMATS}
        disabled={disabled}
        data-testid="pdfx-output-format-select"
        comboboxProps={{ withinPortal: true, zIndex: Z_INDEX_AUTOMATE_DROPDOWN }}
      />
      <Text size="xs" c="dimmed">
        {t(
          "convert.pdfxNote",
          "Ask your printer which one they want. PDF/X-1a is the most widely accepted; PDF/X-4 keeps transparency. Colours are converted to CMYK for print.",
        )}
      </Text>
    </Stack>
  );
};

export default ConvertToPdfxSettings;
