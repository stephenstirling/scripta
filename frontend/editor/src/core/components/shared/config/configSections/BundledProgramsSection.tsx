import { Anchor, Group, Table, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { BUNDLED_PROGRAMS } from "@app/data/bundledPrograms";
import { SOURCE_SET_URL } from "@app/constants/branding";
import { Icon } from "@app/ui/Icon";

/** The programs installed with Scripta, each under its own licence, with where to get its source code. */
export default function BundledProgramsSection() {
  const { t } = useTranslation();
  return (
    <>
      <Text size="xs" c="dimmed" mb="xs">
        {t(
          "settings.bundled.note",
          "Each runs as a separate program under its own licence. Their licence texts are installed with them, in the runtime and tools folders inside Scripta's install folder.",
        )}
      </Text>
      <Text size="xs" c="dimmed" mb="sm">
        {t(
          "settings.bundled.exactSource",
          "The exact source code of these programs, at the versions this copy of Scripta includes, is published on its own release page, one download per program.",
        )}{" "}
        {/* One release holds the source of the pinned versions (installer/bundled-sources.json); a release links to it. */}
        <Anchor href={SOURCE_SET_URL} target="_blank" rel="noopener noreferrer" size="xs" data-testid="bundled-exact-source">
          <Group gap={4} wrap="nowrap" component="span" display="inline-flex">
            {t("settings.bundled.exactSourceLink", "Get the source code")}
            <Icon name="external-link" size="0.8rem" />
          </Group>
        </Anchor>
      </Text>
      <Table striped withTableBorder fz="sm" data-testid="bundled-programs">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t("settings.bundled.program", "Program")}</Table.Th>
            <Table.Th>{t("settings.bundled.version", "Version")}</Table.Th>
            <Table.Th>{t("settings.licenses.license", "Licence")}</Table.Th>
            <Table.Th>{t("settings.bundled.source", "Source")}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {BUNDLED_PROGRAMS.map((program) => (
            <Table.Tr key={program.id}>
              <Table.Td>
                <Text size="sm">{program.name}</Text>
                <Text size="xs" c="dimmed">
                  {t(`settings.bundled.use.${program.id}`, program.use)}
                </Text>
              </Table.Td>
              <Table.Td style={{ whiteSpace: "nowrap" }}>{program.version}</Table.Td>
              <Table.Td>{program.licence}</Table.Td>
              <Table.Td>
                <Anchor href={program.source} target="_blank" rel="noopener noreferrer" size="sm">
                  {new URL(program.source).hostname.replace(/^www\./, "")}
                </Anchor>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </>
  );
}
