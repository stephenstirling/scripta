import { useEffect, useId, useState } from "react";
import { NumberInput, Switch, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { usePreferences } from "@app/contexts/PreferencesContext";
import { SettingsRow } from "@app/components/shared/config/SettingsRow";

const DEFAULT_AUTO_UNZIP_FILE_LIMIT = 4;

/** How saving works, and what happens to ZIPs a tool gives back. Automations are unaffected. */
export function DownloadsCard() {
  const { t } = useTranslation();
  const labelIds = useId();
  const autoUnzipLabelId = `${labelIds}-auto-unzip`;
  const autoUnzipLimitLabelId = `${labelIds}-auto-unzip-limit`;
  const { preferences, updatePreference } = usePreferences();
  const [fileLimitInput, setFileLimitInput] = useState<number | string>(
    preferences.autoUnzipFileLimit,
  );

  useEffect(() => {
    setFileLimitInput(preferences.autoUnzipFileLimit);
  }, [preferences.autoUnzipFileLimit]);

  return (
    <div className="settings-group">
      <Text size="sm" c="dimmed" mb="sm">
        {t(
          "settings.saving.howItWorks",
          "Save (Ctrl+S) writes over the file you opened. Save as, new documents and a tool's results ask where to save, starting in the last folder you used.",
        )}
      </Text>
      <SettingsRow
        id="setting-auto-unzip"
        labelId={autoUnzipLabelId}
        label={t("settings.saving.unpackZips", "Unpack ZIP files from tools")}
        description={t(
          "settings.saving.unpackZipsDescription",
          "When a tool gives back several files in a ZIP, open them as separate files. Turn off to keep the ZIP as it is. Automations are unaffected.",
        )}
      >
        <Switch
          aria-labelledby={autoUnzipLabelId}
          checked={preferences.autoUnzip}
          onChange={(event) =>
            updatePreference("autoUnzip", event.currentTarget.checked)
          }
        />
      </SettingsRow>
      <SettingsRow
        id="setting-auto-unzip-file-limit"
        labelId={autoUnzipLimitLabelId}
        label={t("settings.saving.unpackLimit", "Unpack up to")}
        description={t(
          "settings.saving.unpackLimitDescription",
          "Only unpack a ZIP with this many files or fewer; a bigger one stays a ZIP.",
        )}
      >
        <NumberInput
          aria-labelledby={autoUnzipLimitLabelId}
          value={fileLimitInput}
          onChange={setFileLimitInput}
          onBlur={() => {
            const numValue = Number(fileLimitInput);
            const finalValue =
              !fileLimitInput ||
              isNaN(numValue) ||
              numValue < 1 ||
              numValue > 100
                ? DEFAULT_AUTO_UNZIP_FILE_LIMIT
                : numValue;
            setFileLimitInput(finalValue);
            updatePreference("autoUnzipFileLimit", finalValue);
          }}
          min={1}
          max={100}
          step={1}
          disabled={!preferences.autoUnzip}
          style={{ width: 90 }}
        />
      </SettingsRow>
    </div>
  );
}
