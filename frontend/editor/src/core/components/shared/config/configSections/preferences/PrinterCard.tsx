import { useEffect, useId, useState } from "react";
import { Text } from "@mantine/core";
import { Button } from "@app/ui/Button";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@app/components/shared/config/SettingsRow";
import { changeHostPrinter, type PrinterState } from "@app/services/hostWindow";
import { webViewHost } from "@app/services/webViewHost";

/**
 * The "Scripta" printer, which opens anything printed to it in Scripta. Only Scripta's Windows window can add
 * it, so the card is drawn nowhere else.
 */
export function PrinterCard() {
  const { t } = useTranslation();
  const labelId = useId();
  const [state, setState] = useState<PrinterState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void changeHostPrinter("status")?.then(setState);
  }, []);

  if (!webViewHost() || state === null) return null;

  const change = async () => {
    setBusy(true);
    const next = await changeHostPrinter(state.installed ? "remove" : "add");
    if (next) setState(next);
    setBusy(false);
  };

  return (
    <div className="settings-group">
      <SettingsRow
        id="setting-scripta-printer"
        labelId={labelId}
        label={t("settings.printer.label", "Scripta printer")}
        description={
          <>
            {state.installed
              ? t(
                  "settings.printer.installed",
                  "Choose Scripta in any app's Print window and what you print opens here as a PDF.",
                )
              : t(
                  "settings.printer.notInstalled",
                  "Adds a printer called Scripta to every app's Print window. Windows asks an administrator once.",
                )}
            {state.error && (
              <Text component="span" size="sm" c="var(--c-danger)" display="block" mt={4}>
                {state.error}
              </Text>
            )}
          </>
        }
      >
        <Button variant="secondary" aria-labelledby={labelId} loading={busy} onClick={() => void change()}>
          {state.installed ? t("settings.printer.remove", "Remove printer") : t("settings.printer.add", "Add printer")}
        </Button>
      </SettingsRow>
    </div>
  );
}
