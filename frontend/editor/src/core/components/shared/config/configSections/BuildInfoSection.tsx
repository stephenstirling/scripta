import { useTranslation } from "react-i18next";
import { Anchor, Group, Stack, Text } from "@mantine/core";
import { useAppConfig } from "@app/contexts/AppConfigContext";
import { RELEASES_URL } from "@app/constants/branding";
import { Icon } from "@app/ui/Icon";

// Tests and other tools that skip vite.config don't define these.
const COMMIT = typeof __BUILD_COMMIT__ === "string" ? __BUILD_COMMIT__ : "";
const BUILT = typeof __BUILD_TIME__ === "string" ? __BUILD_TIME__ : "";

/** Which build this is, so two installed copies can be told apart. */
export default function BuildInfoSection() {
  const { t } = useTranslation();
  const { config } = useAppConfig();
  const unknown = t("settings.build.unknown", "Not known");
  const rows: [string, string, string][] = [
    ["version", t("settings.build.version", "Version"), config?.appVersion ?? t("common.loading", "Loading...")],
    ["commit", t("settings.build.commit", "Commit"), COMMIT || unknown],
    ["built", t("settings.build.built", "Built"), BUILT || unknown],
  ];
  const version = config?.appVersion;
  return (
    <Stack gap="sm">
      <dl className="build-info">
        {rows.map(([key, label, value]) => (
          <div key={key} className="build-info-row">
            <Text component="dt" size="sm" c="dimmed">
              {label}
            </Text>
            <Text component="dd" size="sm" ff={key === "commit" ? "monospace" : undefined} data-testid={`build-${key}`}>
              {value}
            </Text>
          </div>
        ))}
      </dl>
      <Anchor
        href={version ? `${RELEASES_URL}/tag/v${version}` : RELEASES_URL}
        target="_blank"
        rel="noopener noreferrer"
        size="sm"
        data-testid="build-whats-new"
      >
        <Group gap={6} wrap="nowrap">
          {t("settings.build.whatsNew", "What's new in this version")}
          <Icon name="external-link" size="0.9rem" />
        </Group>
      </Anchor>
    </Stack>
  );
}
