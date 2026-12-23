import { useEffect, useState } from "react";
import { Group, Modal, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Button } from "@app/ui/Button";
import { listenForSaveProblems, type SaveProblem } from "@app/components/shared/saving/saveProblemPrompt";
import type { SaveRefusal } from "@app/services/hostSave";

/** The sentence for each refusal; every one ends with the original left as it was. */
export function useSaveProblemText(): (reason: SaveRefusal, name: string) => string {
  const { t } = useTranslation();
  return (reason, name) => {
    switch (reason) {
      case "readOnly":
        return t("saving.problem.readOnly", "{{name}} is read-only, so Scripta can't save over it.", { name });
      case "inUse":
        return t(
          "saving.problem.inUse",
          "{{name}} is open in another program, so Scripta can't save over it. Close it there, or save a copy somewhere else.",
          { name },
        );
      case "changed":
        return t(
          "saving.problem.changed",
          "{{name}} was changed by another program after you opened it. Saving over it would lose those changes.",
          { name },
        );
      case "missing":
        return t("saving.problem.missing", "{{name}} or its folder has been moved or deleted.", { name });
      case "noAccess":
        return t("saving.problem.noAccess", "Windows won't let Scripta save {{name}} in that folder.", { name });
      default:
        return t("saving.problem.failed", "Saving {{name}} didn't finish. The file on your computer wasn't changed.", {
          name,
        });
    }
  };
}

/** Asks what to do when a save was refused: Save as, or leave it. Mounted once, in HostRequests. */
export function SaveProblemDialog() {
  const { t } = useTranslation();
  const text = useSaveProblemText();
  const [problem, setProblem] = useState<SaveProblem | null>(null);

  useEffect(() => {
    listenForSaveProblems(setProblem);
    return () => listenForSaveProblems(null);
  }, []);

  return (
    <Modal
      opened={problem !== null}
      onClose={() => problem?.answer(false)}
      title={t("saving.problem.title", "Couldn't save")}
      centered
      size="auto"
    >
      {problem && (
        <Stack gap="md" maw="28rem">
          <Text size="md">{text(problem.reason, problem.name)}</Text>
          <Group justify="flex-end" gap="sm">
            <Button variant="secondary" onClick={() => problem.answer(false)}>
              {t("saving.problem.cancel", "Cancel")}
            </Button>
            <Button onClick={() => problem.answer(true)} data-autofocus>
              {t("saving.problem.saveAs", "Save as…")}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
