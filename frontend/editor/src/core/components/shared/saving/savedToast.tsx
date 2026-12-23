import { Group, Text } from "@mantine/core";
import { Button } from "@app/ui/Button";
import { alert } from "@app/components/toast";
import i18n from "@app/i18n";
import { fileNameOf, folderOf, openSaved, showSaved } from "@app/services/hostSave";

/** "Saved to <folder>", with Open and Show in folder: the confirmation in place of the browser's download bar. */
export function showSavedToast(path: string): void {
  const t = i18n.t.bind(i18n);
  alert({
    alertType: "success",
    title: t("saving.savedTo", "Saved to {{folder}}", { folder: folderOf(path) }),
    body: (
      <Group gap="xs" mt={4}>
        <Text size="sm">{fileNameOf(path)}</Text>
        <Button size="sm" variant="secondary" onClick={() => openSaved(path)}>
          {t("saving.open", "Open")}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => showSaved(path)}>
          {t("saving.showInFolder", "Show in folder")}
        </Button>
      </Group>
    ),
    expandable: false,
    durationMs: 8000,
  });
}
