import {
  Checkbox,
  Group,
  NumberInput,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Button } from "@app/ui/Button";
import { Icon } from "@app/ui/Icon";
import { Z_INDEX_AUTOMATE_DROPDOWN } from "@app/styles/zIndex";
import type { PageLabelsParameters } from "@app/hooks/tools/pageLabels/usePageLabelsParameters";
import {
  previewLabels,
  previewPageCount,
  type LabelRange,
  type LabelStyle,
} from "@app/utils/pageLabels";

interface PageLabelsSettingsProps {
  parameters: PageLabelsParameters;
  onParameterChange: <K extends keyof PageLabelsParameters>(
    key: K,
    value: PageLabelsParameters[K],
  ) => void;
  disabled?: boolean;
}

/** The ranges editor: each row starts a new numbering at a page and runs until the next row. */
const PageLabelsSettings = ({
  parameters,
  onParameterChange,
  disabled = false,
}: PageLabelsSettingsProps) => {
  const { t } = useTranslation();
  const { ranges, clear } = parameters;

  const styles: { value: LabelStyle; label: string }[] = [
    { value: "DECIMAL", label: t("pageLabels.style.DECIMAL", "1, 2, 3") },
    {
      value: "LOWER_ROMAN",
      label: t("pageLabels.style.LOWER_ROMAN", "i, ii, iii"),
    },
    {
      value: "UPPER_ROMAN",
      label: t("pageLabels.style.UPPER_ROMAN", "I, II, III"),
    },
    {
      value: "LOWER_LETTERS",
      label: t("pageLabels.style.LOWER_LETTERS", "a, b, c"),
    },
    {
      value: "UPPER_LETTERS",
      label: t("pageLabels.style.UPPER_LETTERS", "A, B, C"),
    },
    { value: "NONE", label: t("pageLabels.style.NONE", "Prefix only") },
  ];

  const setRanges = (next: LabelRange[]) => onParameterChange("ranges", next);
  const update = (id: number, change: Partial<LabelRange>) =>
    setRanges(ranges.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const remove = (id: number) => setRanges(ranges.filter((r) => r.id !== id));
  const add = () => {
    const lastStart = Math.max(...ranges.map((r) => r.startPage));
    const nextId = Math.max(0, ...ranges.map((r) => r.id)) + 1;
    setRanges([
      ...ranges,
      {
        id: nextId,
        startPage: lastStart + 1,
        style: "DECIMAL",
        prefix: "",
        startValue: 1,
      },
    ]);
  };

  const duplicateStarts = new Set(
    ranges
      .map((r) => r.startPage)
      .filter((page, index, all) => all.indexOf(page) !== index),
  );
  const firstId =
    ranges.length > 0
      ? ranges.reduce((a, b) => (b.startPage < a.startPage ? b : a)).id
      : -1;
  const preview = previewLabels(ranges, previewPageCount(ranges));

  return (
    <Stack gap="md">
      <Checkbox
        label={t("pageLabels.clear.label", "Remove all page labels")}
        description={t(
          "pageLabels.clear.desc",
          "Viewers then number pages by their position in the file.",
        )}
        checked={clear}
        onChange={(event) =>
          onParameterChange("clear", event.currentTarget.checked)
        }
        disabled={disabled}
      />

      {!clear && (
        <>
          <Text size="sm" c="dimmed">
            {t(
              "pageLabels.note",
              "Each row starts a numbering at a page and runs until the next row starts. Page content does not change.",
            )}
          </Text>

          {ranges.map((range) => (
            <Stack
              key={range.id}
              gap="xs"
              data-testid="page-label-range"
              style={{
                borderBottom: "1px solid var(--c-border-subtle)",
                paddingBottom: "0.75rem",
              }}
            >
              <Group grow align="flex-start" wrap="nowrap">
                <NumberInput
                  label={t("pageLabels.from", "From page")}
                  value={range.startPage}
                  onChange={(v) =>
                    update(range.id, {
                      startPage: typeof v === "number" ? v : 1,
                    })
                  }
                  min={1}
                  allowDecimal={false}
                  error={
                    duplicateStarts.has(range.startPage)
                      ? t("pageLabels.duplicate", "Another row starts here")
                      : undefined
                  }
                  disabled={disabled}
                />
                <Select
                  label={t("pageLabels.styleLabel", "Style")}
                  value={range.style}
                  onChange={(v) =>
                    update(range.id, { style: (v ?? "DECIMAL") as LabelStyle })
                  }
                  data={styles}
                  allowDeselect={false}
                  disabled={disabled}
                  comboboxProps={{
                    withinPortal: true,
                    zIndex: Z_INDEX_AUTOMATE_DROPDOWN,
                  }}
                />
              </Group>
              <Group grow align="flex-end" wrap="nowrap">
                <TextInput
                  label={t("pageLabels.prefix", "Prefix")}
                  placeholder="A-"
                  value={range.prefix}
                  onChange={(e) =>
                    update(range.id, { prefix: e.currentTarget.value })
                  }
                  disabled={disabled}
                />
                <NumberInput
                  label={t("pageLabels.startAt", "Start at")}
                  value={range.startValue}
                  onChange={(v) =>
                    update(range.id, {
                      startValue: typeof v === "number" ? v : 1,
                    })
                  }
                  min={1}
                  allowDecimal={false}
                  disabled={disabled || range.style === "NONE"}
                />
                <Button
                  variant="tertiary"
                  accent="danger"
                  leftSection={<Icon name="trash" size={16} />}
                  aria-label={t("pageLabels.remove", "Remove this row")}
                  onClick={() => remove(range.id)}
                  disabled={
                    disabled || ranges.length === 1 || range.id === firstId
                  }
                  style={{ flex: "0 0 auto" }}
                />
              </Group>
            </Stack>
          ))}

          <Button
            variant="secondary"
            leftSection={<Icon name="plus" size={16} />}
            onClick={add}
            disabled={disabled}
            text={t("pageLabels.add", "Add a row")}
          />

          <Stack gap={2}>
            <Text size="sm" fw={500}>
              {t("pageLabels.previewLabel", "How the pages will read")}
            </Text>
            <Text size="sm" data-testid="page-label-preview">
              {preview.join(", ")}
            </Text>
          </Stack>
        </>
      )}
    </Stack>
  );
};

export default PageLabelsSettings;
