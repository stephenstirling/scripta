import { useEffect, useMemo, useState } from "react";
import { Group, Loader, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Button } from "@app/ui/Button";
import { Icon } from "@app/ui/Icon";
import "@app/tools/pdfTextEditor/components/FindBar.css";
import "@app/tools/pdfTextEditor/components/ProofreadBar.css";
import { EditTextCommand } from "@app/tools/pdfTextEditor/commands/EditTextCommand";
import { ensureAllPagesRead } from "@app/tools/pdfTextEditor/hooks/useDocumentLoader";
import { useSpellcheckPreference } from "@app/tools/pdfTextEditor/util/spellcheck";
import type { EditorStore } from "@app/tools/pdfTextEditor/store/EditorStore";
import type { PageSnapshot, TextRunSnapshot } from "@app/tools/pdfTextEditor/types";
import { applyReplacement, checkTexts, issueContext, type ProofreadIssue } from "@app/services/proofreading";

interface ProofreadBarProps {
  store: EditorStore;
  pages: PageSnapshot[];
  onClose: () => void;
}

interface Finding {
  pageIndex: number;
  runId: string;
  /** The run's text when it was checked; a run whose text has changed since is checked again. */
  text: string;
  issue: ProofreadIssue;
}

// The server's per-request limits (ProofreadingController), with room to spare.
const BATCH_TEXTS = 500;
const BATCH_CHARS = 200_000;
const RUN_CHARS = 20_000;

/** Runs worth checking: visible, editable, with words in them. Invisible text is a scan's OCR layer. */
function checkable(run: TextRunSnapshot): boolean {
  return !run.locked && run.renderMode !== 3 && /\p{L}{2}/u.test(run.text) && run.text.length <= RUN_CHARS;
}

function batches(runs: TextRunSnapshot[]): TextRunSnapshot[][] {
  const out: TextRunSnapshot[][] = [];
  let batch: TextRunSnapshot[] = [];
  let chars = 0;
  for (const run of runs) {
    if (batch.length === BATCH_TEXTS || chars + run.text.length > BATCH_CHARS) {
      out.push(batch);
      batch = [];
      chars = 0;
    }
    batch.push(run);
    chars += run.text.length;
  }
  if (batch.length > 0) out.push(batch);
  return out;
}

async function check(runs: TextRunSnapshot[], language: string) {
  const findings: Finding[] = [];
  for (const batch of batches(runs)) {
    const { supported, results } = await checkTexts(
      batch.map((run) => run.text),
      language,
    );
    if (!supported) return null;
    batch.forEach((run, i) => {
      for (const issue of results[i] ?? []) {
        findings.push({ pageIndex: run.pageIndex, runId: run.id, text: run.text, issue });
      }
    });
  }
  return findings;
}

/**
 * Spelling and grammar for the whole document, one issue at a time, as in a word processor:
 * each is selected on the page with its suggestions, and a fix rewrites that text box through
 * the same EditTextCommand as typing, so Undo takes it back. Opened with F7 or the panel button.
 */
export function ProofreadBar({ store, pages, onClose }: ProofreadBarProps) {
  const { t } = useTranslation();
  const spellcheck = useSpellcheckPreference();
  const language = spellcheck.lang;
  const [findings, setFindings] = useState<Finding[] | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    let current = true;
    // Let the bar paint before the synchronous read of every page.
    const id = setTimeout(() => {
      ensureAllPagesRead(store);
      const runs = store.getState().pages.flatMap((page) => page.runs.filter(checkable));
      check(runs, language)
        .then((found) => {
          if (!current) return;
          if (found === null) setUnsupported(true);
          else setFindings(found);
        })
        .catch(() => {
          if (current) setFailed(true);
        });
    }, 0);
    return () => {
      current = false;
      clearTimeout(id);
    };
  }, [store, language]);

  useEffect(() => () => store.selection.highlight.set(null), [store]);

  // An edit made elsewhere (typing, Find and replace) leaves offsets pointing at the wrong words.
  const live = useMemo(() => (findings ?? []).filter((finding) => textOf(pages, finding) === finding.text), [findings, pages]);
  const position = Math.min(index, Math.max(0, live.length - 1));
  const finding = live[position];

  useEffect(() => {
    if (!finding) return;
    store.selection.selectOne(finding.runId);
    store.selection.highlight.set(finding.runId);
    document
      .querySelector<HTMLElement>(`[data-testid="pdf-editor-run-${finding.runId}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [finding, store]);

  const dismiss = (target: Finding) => setFindings((all) => (all ?? []).filter((f) => f !== target));

  const fix = async (target: Finding, replacement: string) => {
    const nextText = applyReplacement(target.text, target.issue, replacement);
    store.dispatch(new EditTextCommand({ pageIndex: target.pageIndex, runId: target.runId, nextText }));
    // The run's other issues moved with the edit, so the run is checked again as it now reads.
    const others = (findings ?? []).filter((f) => f.runId !== target.runId);
    let rechecked: Finding[] = [];
    try {
      const { supported, results } = await checkTexts([nextText], language);
      if (supported) {
        rechecked = (results[0] ?? []).map((issue) => ({ ...target, text: nextText, issue }));
      }
    } catch {
      // Without a fresh check, the run's remaining issues are simply not shown again.
    }
    setFindings([...others, ...rechecked].sort(byPosition(pages)));
  };

  let body;
  if (failed) {
    body = <Text size="sm">{t("proofreading.failed", "The check couldn't run. Try again in a moment.")}</Text>;
  } else if (unsupported) {
    body = (
      <Text size="sm">
        {t("proofreading.englishOnly", "Grammar checks are available in English. Spelling is still underlined as you type.")}
      </Text>
    );
  } else if (findings === null) {
    body = (
      <Group gap="xs">
        <Loader size="xs" />
        <Text size="sm">{t("proofreading.checking", "Checking the document…")}</Text>
      </Group>
    );
  } else if (!finding) {
    body = <Text size="sm">{t("proofreading.clean", "No spelling or grammar issues found.")}</Text>;
  } else {
    const context = issueContext(finding.text, finding.issue, 40);
    body = (
      <div className="pdf-editor-proofread__issue">
        <Text size="sm" fw={500}>
          {finding.issue.message}
        </Text>
        <Text size="xs" c="dimmed">
          {context.before}
          <mark className="pdf-editor-proofread__flagged">{context.flagged}</mark>
          {context.after}
        </Text>
        <Group gap={4} mt={4}>
          {finding.issue.replacements.slice(0, 4).map((replacement) => (
            <Button
              key={replacement}
              size="sm"
              variant="secondary"
              onClick={() => void fix(finding, replacement)}
              data-testid="pdf-editor-proofread-fix"
            >
              {replacement === "" ? t("proofreading.remove", "Remove") : replacement}
            </Button>
          ))}
          <Button
            size="sm"
            variant="tertiary"
            accent="neutral"
            onClick={() => dismiss(finding)}
            data-testid="pdf-editor-proofread-ignore"
          >
            {t("proofreading.ignore", "Ignore")}
          </Button>
        </Group>
      </div>
    );
  }

  return (
    <div className="pdf-editor-findbar" data-testid="pdf-editor-proofread-bar">
      <Icon name="spell-check" size={20} />
      <div className="pdf-editor-proofread__body">{body}</div>
      {live.length > 0 && (
        <Group gap={2} wrap="nowrap">
          <Text size="xs" c="dimmed" mr={4}>
            {t("proofreading.position", "{{current}} of {{total}}", {
              current: position + 1,
              total: live.length,
            })}
          </Text>
          <Button
            size="sm"
            variant="tertiary"
            accent="neutral"
            aria-label={t("proofreading.previous", "Previous issue")}
            leftSection={<Icon name="chevron-up" size={18} />}
            onClick={() => setIndex((position - 1 + live.length) % live.length)}
          />
          <Button
            size="sm"
            variant="tertiary"
            accent="neutral"
            aria-label={t("proofreading.next", "Next issue")}
            leftSection={<Icon name="chevron-down" size={18} />}
            onClick={() => setIndex((position + 1) % live.length)}
          />
        </Group>
      )}
      <Button
        size="sm"
        variant="tertiary"
        accent="neutral"
        aria-label={t("proofreading.close", "Close spelling and grammar")}
        leftSection={<Icon name="x" size={18} />}
        onClick={onClose}
        data-testid="pdf-editor-proofread-close"
      />
    </div>
  );
}

function textOf(pages: PageSnapshot[], finding: Finding): string | undefined {
  const page = pages.find((p) => p.pageIndex === finding.pageIndex);
  return page?.runs.find((run) => run.id === finding.runId)?.text;
}

/** Reading order: page, then where the run sits in that page's list, then where in the run. */
function byPosition(pages: PageSnapshot[]) {
  const order = new Map<string, number>();
  for (const page of pages) page.runs.forEach((run, i) => order.set(run.id, page.pageIndex * 1e6 + i));
  return (a: Finding, b: Finding) => (order.get(a.runId) ?? 0) - (order.get(b.runId) ?? 0) || a.issue.offset - b.issue.offset;
}
