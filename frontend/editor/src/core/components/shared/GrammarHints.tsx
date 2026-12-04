import { useState } from "react";
import { Group, Popover, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Button } from "@app/ui/Button";
import { Icon } from "@app/ui/Icon";
import { useGrammarIssues } from "@app/hooks/useGrammarIssues";
import { applyReplacement, issueContext, type ProofreadIssue } from "@app/services/proofreading";
import "@app/components/shared/GrammarHints.css";

interface GrammarHintsProps {
  text: string;
  /** Receives the whole text with one suggestion applied. */
  onChange: (text: string) => void;
  disabled?: boolean;
}

/**
 * A quiet line under a text field that says how many grammar or style suggestions its text has,
 * and opens them to apply. Draws nothing while there are none.
 */
export function GrammarHints({ text, onChange, disabled }: GrammarHintsProps) {
  const { t } = useTranslation();
  const issues = useGrammarIssues(text, !disabled);
  const [opened, setOpened] = useState(false);

  if (issues.length === 0) return null;

  const apply = (issue: ProofreadIssue, replacement: string) => {
    onChange(applyReplacement(text, issue, replacement));
    if (issues.length === 1) setOpened(false);
  };

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-start" width={320} shadow="md" withinPortal>
      <Popover.Target>
        <Button
          variant="tertiary"
          size="sm"
          px="none"
          className="grammar-hints__toggle"
          leftSection={<Icon name="spell-check" size="0.875rem" />}
          onClick={() => setOpened((o) => !o)}
          aria-expanded={opened}
        >
          {t("proofreading.suggestions", { count: issues.length })}
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="sm" className="grammar-hints__list">
          {issues.map((issue) => {
            const context = issueContext(text, issue);
            return (
              <Stack key={`${issue.offset}-${issue.ruleId}`} gap={4} className="grammar-hints__item">
                <Text size="sm">{issue.message}</Text>
                <Text size="xs" c="dimmed">
                  {context.before}
                  <mark className="grammar-hints__flagged">{context.flagged}</mark>
                  {context.after}
                </Text>
                {issue.replacements.length > 0 && (
                  <Group gap={4}>
                    {issue.replacements.slice(0, 3).map((replacement) => (
                      <Button key={replacement} size="sm" variant="secondary" onClick={() => apply(issue, replacement)}>
                        {replacement === "" ? t("proofreading.remove", "Remove") : replacement}
                      </Button>
                    ))}
                  </Group>
                )}
              </Stack>
            );
          })}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
