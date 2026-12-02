import {
  Checkbox,
  Group,
  NumberInput,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Button } from "@app/ui/Button";
import { Icon } from "@app/ui/Icon";
import { SegmentedControl } from "@app/ui/SegmentedControl";
import type { EditLinksParameters } from "@app/hooks/tools/editLinks/useEditLinksParameters";
import {
  isNewLinkValid,
  isPageSelectionValid,
  newLinkRow,
  type NewLinkRow,
  type NewLinkTarget,
} from "@app/utils/editLinks";

interface EditLinksSettingsProps {
  parameters: EditLinksParameters;
  onParameterChange: <K extends keyof EditLinksParameters>(
    key: K,
    value: EditLinksParameters[K],
  ) => void;
  disabled?: boolean;
}

/** Four independent groups of link changes; the server applies them in the order shown. */
const EditLinksSettings = ({
  parameters,
  onParameterChange,
  disabled = false,
}: EditLinksSettingsProps) => {
  const { t } = useTranslation();
  const { newLinks } = parameters;

  const setNewLinks = (next: NewLinkRow[]) =>
    onParameterChange("newLinks", next);
  const update = (id: number, change: Partial<NewLinkRow>) =>
    setNewLinks(
      newLinks.map((row) => (row.id === id ? { ...row, ...change } : row)),
    );
  const remove = (id: number) =>
    setNewLinks(newLinks.filter((row) => row.id !== id));
  const add = () =>
    setNewLinks([
      ...newLinks,
      newLinkRow(Math.max(0, ...newLinks.map((row) => row.id)) + 1),
    ]);

  const pagesError = (value: string) =>
    isPageSelectionValid(value)
      ? undefined
      : t("editLinks.pagesInvalid", "Use pages like 1,3,5-9, or all");
  const number = (value: string | number, fallback: number) =>
    typeof value === "number" ? value : fallback;

  return (
    <Stack gap="lg">
      <Stack gap="xs">
        <Text fw={600}>{t("editLinks.remove.title", "Remove links")}</Text>
        <Checkbox
          label={t("editLinks.remove.all", "Remove every link")}
          checked={parameters.removeAll}
          onChange={(event) =>
            onParameterChange("removeAll", event.currentTarget.checked)
          }
          disabled={disabled}
        />
        {!parameters.removeAll && (
          <>
            <TextInput
              label={t("editLinks.remove.pages", "Remove all links on pages")}
              placeholder="1,3,5-9"
              value={parameters.removeOnPages}
              onChange={(event) =>
                onParameterChange("removeOnPages", event.currentTarget.value)
              }
              error={pagesError(parameters.removeOnPages)}
              disabled={disabled}
            />
            <TextInput
              label={t(
                "editLinks.remove.address",
                "Remove links whose address contains",
              )}
              description={t(
                "editLinks.remove.addressDesc",
                "Capital letters do not matter. Links to pages are kept.",
              )}
              placeholder="tracking.example.com"
              value={parameters.removeUrlContaining}
              onChange={(event) =>
                onParameterChange(
                  "removeUrlContaining",
                  event.currentTarget.value,
                )
              }
              disabled={disabled}
            />
          </>
        )}
      </Stack>

      <Stack gap="xs">
        <Text fw={600}>
          {t("editLinks.replace.title", "Change web addresses")}
        </Text>
        <Text size="sm" c="dimmed">
          {t(
            "editLinks.replace.note",
            "Replaces text inside the address of every link that opens a website. Capital letters matter.",
          )}
        </Text>
        <TextInput
          label={t("editLinks.replace.from", "Find")}
          placeholder="http://old.example.com"
          value={parameters.replaceFrom}
          onChange={(event) =>
            onParameterChange("replaceFrom", event.currentTarget.value)
          }
          disabled={disabled}
        />
        <TextInput
          label={t("editLinks.replace.to", "Replace with")}
          placeholder="https://new.example.com"
          value={parameters.replaceTo}
          onChange={(event) =>
            onParameterChange("replaceTo", event.currentTarget.value)
          }
          disabled={disabled || parameters.replaceFrom === ""}
        />
      </Stack>

      <Stack gap="xs">
        <Text fw={600}>{t("editLinks.add.title", "Add links")}</Text>
        <Text size="sm" c="dimmed">
          {t(
            "editLinks.add.note",
            "Positions are in points (72 to an inch), measured from the top-left corner of the page. A US Letter page is 612 by 792.",
          )}
        </Text>

        {newLinks.map((row) => (
          <Stack
            key={row.id}
            gap="xs"
            data-testid="new-link-row"
            style={{
              borderBottom: "1px solid var(--c-border-subtle)",
              paddingBottom: "0.75rem",
            }}
          >
            <SegmentedControl<NewLinkTarget>
              value={row.target}
              onChange={(target) => update(row.id, { target })}
              options={[
                {
                  value: "url",
                  label: t("editLinks.add.toWebsite", "Website"),
                },
                { value: "page", label: t("editLinks.add.toPage", "Page") },
              ]}
              ariaLabel={t("editLinks.add.target", "Link goes to")}
              disabled={disabled}
            />
            {row.target === "url" ? (
              <TextInput
                label={t("editLinks.add.address", "Web address")}
                placeholder="https://example.com"
                value={row.url}
                onChange={(event) =>
                  update(row.id, { url: event.currentTarget.value })
                }
                error={
                  !isNewLinkValid(row) && row.url.trim() === ""
                    ? t("editLinks.add.addressNeeded", "Enter a web address")
                    : undefined
                }
                disabled={disabled}
              />
            ) : (
              <NumberInput
                label={t("editLinks.add.targetPage", "Jump to page")}
                value={row.targetPage}
                onChange={(v) => update(row.id, { targetPage: number(v, 1) })}
                min={1}
                allowDecimal={false}
                disabled={disabled}
              />
            )}
            <Group grow align="flex-start" wrap="nowrap">
              <NumberInput
                label={t("editLinks.add.page", "On page")}
                value={row.page}
                onChange={(v) => update(row.id, { page: number(v, 1) })}
                min={1}
                allowDecimal={false}
                disabled={disabled}
              />
              <NumberInput
                label={t("editLinks.add.left", "From left")}
                value={row.x}
                onChange={(v) => update(row.id, { x: number(v, 0) })}
                min={0}
                disabled={disabled}
              />
              <NumberInput
                label={t("editLinks.add.top", "From top")}
                value={row.y}
                onChange={(v) => update(row.id, { y: number(v, 0) })}
                min={0}
                disabled={disabled}
              />
            </Group>
            <Group grow align="flex-end" wrap="nowrap">
              <NumberInput
                label={t("editLinks.add.width", "Width")}
                value={row.width}
                onChange={(v) => update(row.id, { width: number(v, 0) })}
                min={1}
                disabled={disabled}
              />
              <NumberInput
                label={t("editLinks.add.height", "Height")}
                value={row.height}
                onChange={(v) => update(row.id, { height: number(v, 0) })}
                min={1}
                disabled={disabled}
              />
              <Button
                variant="tertiary"
                accent="danger"
                leftSection={<Icon name="trash" size={16} />}
                aria-label={t("editLinks.add.remove", "Remove this link")}
                onClick={() => remove(row.id)}
                disabled={disabled}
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
          text={t("editLinks.add.button", "Add a link")}
        />
      </Stack>

      <Stack gap="xs">
        <Text fw={600}>
          {t("editLinks.printed.title", "Make printed addresses clickable")}
        </Text>
        <Checkbox
          label={t(
            "editLinks.printed.label",
            "Link web addresses written in the text",
          )}
          description={t(
            "editLinks.printed.desc",
            "Finds http://, https:// and www. addresses that are not links yet. Rotated pages are skipped.",
          )}
          checked={parameters.linkPrintedUrls}
          onChange={(event) =>
            onParameterChange("linkPrintedUrls", event.currentTarget.checked)
          }
          disabled={disabled}
        />
        {parameters.linkPrintedUrls && (
          <TextInput
            label={t("editLinks.printed.pages", "Only on pages")}
            description={t(
              "editLinks.printed.pagesDesc",
              "Leave blank for every page",
            )}
            placeholder="all"
            value={parameters.linkPrintedUrlsOnPages}
            onChange={(event) =>
              onParameterChange(
                "linkPrintedUrlsOnPages",
                event.currentTarget.value,
              )
            }
            error={pagesError(parameters.linkPrintedUrlsOnPages)}
            disabled={disabled}
          />
        )}
      </Stack>
    </Stack>
  );
};

export default EditLinksSettings;
