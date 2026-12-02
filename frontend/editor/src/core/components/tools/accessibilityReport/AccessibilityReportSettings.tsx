import { Stack, Text, Radio } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  AccessibilityProfile,
  AccessibilityReportParameters,
} from "@app/hooks/tools/accessibilityReport/useAccessibilityReportParameters";

interface AccessibilityReportSettingsProps {
  parameters: AccessibilityReportParameters;
  onParameterChange: <K extends keyof AccessibilityReportParameters>(
    key: K,
    value: AccessibilityReportParameters[K],
  ) => void;
  disabled?: boolean;
}

const AccessibilityReportSettings = ({
  parameters,
  onParameterChange,
  disabled = false,
}: AccessibilityReportSettingsProps) => {
  const { t } = useTranslation();

  return (
    <Stack gap="md">
      <Radio.Group
        label={t("accessibilityReport.profile.label", "Standard to check")}
        value={parameters.profile}
        onChange={(value) =>
          onParameterChange("profile", value as AccessibilityProfile)
        }
      >
        <Stack gap="xs" mt="xs">
          <Radio
            value="ua1"
            disabled={disabled}
            label={t(
              "accessibilityReport.profile.ua1",
              "PDF/UA-1 (most widely required)",
            )}
          />
          <Radio
            value="ua2"
            disabled={disabled}
            label={t("accessibilityReport.profile.ua2", "PDF/UA-2")}
          />
        </Stack>
      </Radio.Group>

      <Text size="xs" c="dimmed">
        {t(
          "accessibilityReport.note",
          "The check holds the file to the standard whether or not it claims to meet it. Automatic checks cannot judge reading order, colour contrast or whether descriptions make sense, so the report lists those for you to review.",
        )}
      </Text>
    </Stack>
  );
};

export default AccessibilityReportSettings;
