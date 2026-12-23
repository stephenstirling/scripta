import React, { useState } from "react";
import { Anchor, Code, Group, List, Paper, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Button } from "@app/ui/Button";
import { Icon } from "@app/ui/Icon";
import { useAppConfig } from "@app/contexts/AppConfigContext";
import { useFooterInfo } from "@app/hooks/useFooterInfo";
import { UPSTREAM_NAME, UPSTREAM_URL } from "@app/constants/branding";
import { MIT_LICENCE_TEXT, SCRIPTA_COPYRIGHT } from "@app/data/scriptaLicence";

interface LegalLink {
  key: string;
  label: string;
  href: string;
}

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Anchor href={href} target="_blank" rel="noopener noreferrer" size="sm">
      <Group gap={6} wrap="nowrap">
        {children}
        <Icon name="external-link" size="0.9rem" />
      </Group>
    </Anchor>
  );
}

/**
 * Scripta's licence, the project it's built on, and what it does with your data. The privacy note describes what
 * the code does; change it with the code (update checks in updateService.ts, trust lists in
 * CertificateValidationService, timestamp servers in the Timestamp tool).
 */
const LegalSection: React.FC = () => {
  const { t } = useTranslation();
  const { config } = useAppConfig();
  const { footerInfo } = useFooterInfo();
  const [showLicence, setShowLicence] = useState(false);

  // Policies a server's administrator has set; a desktop copy has none.
  const configured: LegalLink[] = [
    { key: "privacy", label: t("legal.privacy", "Privacy Policy"), href: config?.privacyPolicy ?? footerInfo?.privacyPolicy },
    {
      key: "terms",
      label: t("legal.terms", "Terms and Conditions"),
      href: config?.termsAndConditions ?? footerInfo?.termsAndConditions,
    },
    {
      key: "accessibility",
      label: t("legal.accessibility", "Accessibility"),
      href: config?.accessibilityStatement ?? footerInfo?.accessibilityStatement,
    },
    { key: "impressum", label: t("legal.impressum", "Impressum"), href: config?.impressum ?? footerInfo?.impressum },
  ].filter((link): link is LegalLink => Boolean(link.href && link.href.trim()));

  return (
    <Stack gap="lg">
      <Paper withBorder p="md" radius="md" data-testid="legal-licence">
        <Stack gap="sm">
          <Text fw={600} size="sm">
            {t("settings.legal.licence.title", "Licence")}
          </Text>
          <Text size="sm">
            {t(
              "settings.legal.licence.body",
              "Scripta is free software under the MIT licence: you may use, copy, change and share it, as long as the copyright notice and licence go with it.",
            )}
          </Text>
          <Stack gap={2}>
            {SCRIPTA_COPYRIGHT.map((line) => (
              <Text key={line} size="xs" c="dimmed">
                {line}
              </Text>
            ))}
          </Stack>
          <Group>
            <Button variant="secondary" size="sm" onClick={() => setShowLicence((shown) => !shown)}>
              {showLicence
                ? t("settings.legal.licence.hide", "Hide the licence")
                : t("settings.legal.licence.show", "Read the licence")}
            </Button>
          </Group>
          {showLicence && (
            <Code block style={{ whiteSpace: "pre-wrap", fontSize: "0.75rem" }}>
              {`MIT License\n\n${SCRIPTA_COPYRIGHT.join("\n")}\n\n${MIT_LICENCE_TEXT}`}
            </Code>
          )}
        </Stack>
      </Paper>

      <Paper withBorder p="md" radius="md" data-testid="legal-credit">
        <Stack gap="sm">
          <Text fw={600} size="sm">
            {t("settings.legal.credit.title", "Built on {{upstream}}", { upstream: UPSTREAM_NAME })}
          </Text>
          <Text size="sm">
            {t(
              "settings.legal.credit.body",
              "Scripta is based on {{upstream}} by Stirling PDF Inc., which is also under the MIT licence. Thank you to its authors and contributors.",
              { upstream: UPSTREAM_NAME },
            )}
          </Text>
          <ExternalLink href={UPSTREAM_URL}>{UPSTREAM_NAME}</ExternalLink>
        </Stack>
      </Paper>

      <Paper withBorder p="md" radius="md" data-testid="legal-privacy">
        <Stack gap="sm">
          <Text fw={600} size="sm">
            {t("settings.legal.privacy.title", "Privacy")}
          </Text>
          <List size="sm" spacing={4}>
            <List.Item>
              {t(
                "settings.legal.privacy.local",
                "Your documents stay on this computer. Scripta and the programs it comes with work on them here, and never send them anywhere.",
              )}
            </List.Item>
            <List.Item>
              {t(
                "settings.legal.privacy.noTracking",
                "Scripta collects no usage data, has no analytics and no account, and sets no tracking cookies.",
              )}
            </List.Item>
            <List.Item>
              {t(
                "settings.legal.privacy.updates",
                "To tell you about new versions, Scripta asks GitHub for the latest release when it starts, unless Integra installed it. Like any web request, this shows GitHub your IP address; nothing else is sent.",
              )}
            </List.Item>
            <List.Item>
              {t(
                "settings.legal.privacy.onRequest",
                "A few features go online only when you use them: timestamping a PDF sends a fingerprint of it (not the document) to the timestamp server you choose, sending for signature through DocuSign uses the account you connect, and signature checks can download trust lists if you switch that on.",
              )}
            </List.Item>
            <List.Item>
              {t(
                "settings.legal.privacy.webView",
                "Scripta's window is Microsoft Edge WebView2, part of Windows, which follows your Windows privacy settings.",
              )}
            </List.Item>
          </List>
        </Stack>
      </Paper>

      {configured.length > 0 && (
        <Paper withBorder p="md" radius="md">
          <Stack gap="sm">
            <Text fw={600} size="sm">
              {t("settings.legal.documents.title", "Policies")}
            </Text>
            {configured.map((link) => (
              <ExternalLink key={link.key} href={link.href}>
                {link.label}
              </ExternalLink>
            ))}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
};

export default LegalSection;
