import { Anchor, Table, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { BUNDLED_PROGRAMS } from "@app/data/bundledPrograms";

/** The programs installed with Scripta, each under its own licence, with where to get its source code. */
export default function BundledProgramsSection() {
  const { t } = useTranslation();
  return (
    <>
      <Text size="xs" c="dimmed" mb="sm">
        {t(
          "settings.bundled.note",
          "Each runs as a separate program under its own licence. Their licence texts are installed with them, in the runtime and tools folders inside Scripta's install folder.",
        )}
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
