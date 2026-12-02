import { Stack, Text, Checkbox, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  AccessibilityBasicsParameters,
  isValidLanguageTag,
} from "@app/hooks/tools/accessibilityBasics/useAccessibilityBasicsParameters";

interface AccessibilityBasicsSettingsProps {
  parameters: AccessibilityBasicsParameters;
  onParameterChange: <K extends keyof AccessibilityBasicsParameters>(
    key: K,
    value: AccessibilityBasicsParameters[K],
  ) => void;
  disabled?: boolean;
}

const AccessibilityBasicsSettings = ({
  parameters,
  onParameterChange,
  disabled = false,
}: AccessibilityBasicsSettingsProps) => {
  const { t } = useTranslation();

  const language = parameters.language.trim();
  const languageInvalid = language !== "" && !isValidLanguageTag(language);

  return (
    <Stack gap="md">
      <TextInput
        label={t("accessibilityBasics.language.label", "Document language")}
        description={t(
          "accessibilityBasics.language.desc",
          "A language tag such as en-US or fr. Screen readers use it to pick the right voice. Leave empty to keep the current language.",
        )}
        placeholder="en-US"
        value={parameters.language}
        onChange={(event) =>
          onParameterChange("language", event.currentTarget.value)
        }
        error={
          languageInvalid
            ? t(
                "accessibilityBasics.language.error",
                "Use a language tag such as en-US or fr.",
              )
            : undefined
        }
        disabled={disabled}
      />

      <TextInput
        label={t("accessibilityBasics.title.label", "Document title")}
        description={t(
          "accessibilityBasics.title.desc",
          "Announced by assistive technology and shown in the window. Leave empty to keep the current title.",
        )}
        value={parameters.title}
        onChange={(event) =>
          onParameterChange("title", event.currentTarget.value)
        }
        disabled={disabled}
      />

      <Stack gap="sm">
        <Checkbox
          checked={parameters.showTitle}
          onChange={(event) =>
            onParameterChange("showTitle", event.currentTarget.checked)
          }
          disabled={disabled}
          label={
            <div>
              <Text size="sm">
                {t(
                  "accessibilityBasics.showTitle.label",
                  "Show the title in the window",
                )}
              </Text>
              <Text size="xs" c="dimmed">
                {t(
                  "accessibilityBasics.showTitle.desc",
                  "Viewers show the document title instead of the file name.",
                )}
              </Text>
            </div>
          }
        />
        <Checkbox
          checked={parameters.tabOrder}
          onChange={(event) =>
            onParameterChange("tabOrder", event.currentTarget.checked)
          }
          disabled={disabled}
          label={
            <div>
              <Text size="sm">
                {t(
                  "accessibilityBasics.tabOrder.label",
                  "Tab key follows the structure",
                )}
              </Text>
              <Text size="xs" c="dimmed">
                {t(
                  "accessibilityBasics.tabOrder.desc",
                  "Sets the tab order on every page to follow the document structure.",
                )}
              </Text>
            </div>
          }
        />
      </Stack>

      <Text size="xs" c="dimmed">
        {t(
          "accessibilityBasics.note",
          "These fixes clear common checker failures, but they do not tag the file or make it accessible by themselves. Run the accessibility check to see what is left.",
        )}
      </Text>
    </Stack>
  );
};

export default AccessibilityBasicsSettings;
