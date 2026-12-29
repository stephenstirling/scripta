import { test, expect } from "@app/tests/helpers/stub-test-base";
import type { Page, Route } from "@playwright/test";
import path from "path";
import { downloadBytes, saveAndDownload, stashCurrentDocument, waitForReopenedPage } from "@app/tests/stubbed/saveHelpers";

const SAMPLE = path.join(import.meta.dirname, "../test-fixtures/proofreading-sample.pdf");

/**
 * What the engine's LanguageTool answered for the fixture's sentences, recorded from a real engine. The stub finds
 * each phrase wherever it is in a text, so a text checked again after a fix gets the answers a real check would.
 */
const KNOWN = [
  {
    phrase: "recieved",
    at: 0,
    kind: "SPELLING",
    message: "Possible spelling mistake found.",
    replacements: ["received", "relieved"],
    ruleId: "MORFOLOGIK_RULE_EN_GB",
  },
  {
    phrase: "She go ",
    at: 4,
    length: 2,
    kind: "GRAMMAR",
    message: "The pronoun 'She' is usually used with a third-person or a past tense verb.",
    replacements: ["goes", "went"],
    ruleId: "HE_VERB_AGR",
  },
  {
    phrase: "He go ",
    at: 3,
    length: 2,
    kind: "GRAMMAR",
    message: "The pronoun 'He' is usually used with a third-person or a past tense verb.",
    replacements: ["goes", "went"],
    ruleId: "HE_VERB_AGR",
  },
  {
    phrase: "They was ",
    at: 5,
    length: 3,
    kind: "GRAMMAR",
    message: "The pronoun 'They' must be used with a non-third-person form of a verb.",
    replacements: ["are", "were"],
    ruleId: "PERS_PRONOUN_AGREEMENT",
  },
  {
    phrase: "return back",
    at: 0,
    kind: "STYLE",
    message: "Consider using just “return”.",
    replacements: ["return"],
    ruleId: "RETURN_BACK",
  },
] as const;

function issuesFor(text: string) {
  return KNOWN.flatMap((k) => {
    const found = text.indexOf(k.phrase);
    if (found < 0) return [];
    const length = "length" in k ? k.length : k.phrase.length;
    return [
      { offset: found + k.at, length, kind: k.kind, message: k.message, replacements: [...k.replacements], ruleId: k.ruleId },
    ];
  });
}

async function stubProofreading(page: Page): Promise<string[][]> {
  const checked: string[][] = [];
  await page.route("**/api/v1/proofread/check", async (route: Route) => {
    const { texts } = route.request().postDataJSON() as { texts: string[] };
    checked.push(texts);
    await route.fulfill({ json: { supported: true, results: texts.map(issuesFor) } });
  });
  return checked;
}

const runTexts = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __editor_store: { state: { pages: { runs: { text: string }[] }[] } } }
    ).__editor_store.state.pages.flatMap((p) => p.runs.map((r) => r.text)),
  );

async function openInEditor(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto("/pdf-text-editor", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("pdf-editor-root")).toBeVisible({ timeout: 30_000 });
  await page.locator('[data-testid="pdf-editor-file-input"]').setInputFiles(file);
  await expect(page.getByTestId("pdf-editor-page-0")).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => runTexts(page), { timeout: 30_000 }).toContain("We recieved the letter yesterday.");
}

const fix = (page: Page, replacement: string) =>
  page.getByTestId("pdf-editor-proofread-fix").filter({ hasText: new RegExp(`^${replacement}$`) });

test.describe("Spelling and grammar", () => {
  test("F7 finds each kind of mistake; a fix can be undone, and fixes survive saving and reopening", async ({ page }) => {
    test.setTimeout(180_000);
    await stubProofreading(page);
    await openInEditor(page, SAMPLE);
    const original = await runTexts(page);

    await page.keyboard.press("F7");
    const bar = page.getByTestId("pdf-editor-proofread-bar");
    await expect(bar).toContainText("1 of 3", { timeout: 30_000 });
    await expect(bar).toContainText("recieved");
    await page.getByRole("button", { name: /Next issue/i }).click();
    await expect(bar).toContainText("She go to the office");
    await page.getByRole("button", { name: /Next issue/i }).click();
    await expect(bar).toContainText("return back");

    await page.getByRole("button", { name: /Previous issue/i }).click();
    await page.getByRole("button", { name: /Previous issue/i }).click();
    await fix(page, "received").click();
    await expect.poll(() => runTexts(page)).toContain("We received the letter yesterday.");

    await page.getByTestId("pdf-editor-proofread-close").click();
    await page.keyboard.press("Control+z");
    await expect.poll(() => runTexts(page), { message: "Undo must take the fix back" }).toEqual(original);

    await page.keyboard.press("F7");
    await expect(bar).toContainText("1 of 3", { timeout: 30_000 });
    await fix(page, "received").click();
    await expect.poll(() => runTexts(page)).toContain("We received the letter yesterday.");
    await expect(fix(page, "goes")).toBeVisible();
    await fix(page, "goes").click();
    await expect.poll(() => runTexts(page)).toContain("She goes to the office every day.");
    await expect(bar).toContainText("return back");
    await page.getByTestId("pdf-editor-proofread-close").click();

    const saved = await downloadBytes(await saveAndDownload(page, false));
    expect(saved.subarray(0, 5).toString()).toBe("%PDF-");
    await stashCurrentDocument(page);
    await page
      .locator('[data-testid="pdf-editor-file-input"]')
      .setInputFiles({ name: "saved.pdf", mimeType: "application/pdf", buffer: saved });
    await waitForReopenedPage(page, 0);
    const reopened = await runTexts(page);
    expect(reopened).toContain("We received the letter yesterday.");
    expect(reopened).toContain("She goes to the office every day.");

    await page.keyboard.press("F7");
    await expect(bar, "only the style issue is left").toContainText("1 of 1", { timeout: 30_000 });
    await expect(bar).toContainText("return back");
  });

  test("a comment's grammar hint applies its suggestion", async ({ page }) => {
    test.setTimeout(120_000);
    await stubProofreading(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.locator('[data-testid="file-input"]').first().setInputFiles(SAMPLE);
    await page.getByRole("button", { name: "Comments", exact: true }).first().click({ timeout: 60_000 });
    const card = page.locator("[data-comment-card]").filter({ hasText: "They was late" }).first();
    await expect(card).toBeVisible({ timeout: 30_000 });
    await card.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();

    const hint = page.getByRole("button", { name: "1 grammar suggestion" });
    await expect(hint).toBeVisible({ timeout: 15_000 });
    await hint.click();
    await page.getByRole("button", { name: "were", exact: true }).click();
    await expect(page.locator("textarea").filter({ hasText: "They were late for the meeting." })).toHaveCount(1);
  });

  test("a form field's grammar hint applies its suggestion", async ({ page }) => {
    test.setTimeout(120_000);
    await stubProofreading(page);
    await page.route("**/api/v1/form/fields-with-coordinates", (route: Route) =>
      route.fulfill({
        json: [
          {
            name: "notes",
            label: "notes",
            type: "text",
            value: "He go to the bank every morning.",
            options: null,
            displayOptions: null,
            required: false,
            readOnly: false,
            multiSelect: false,
            multiline: false,
            tooltip: null,
            widgets: [{ pageIndex: 0, x: 40, y: 184, width: 380, height: 26, fontSize: 12, cropBoxHeight: 360 }],
          },
        ],
      }),
    );
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.locator('[data-testid="file-input"]').first().setInputFiles(SAMPLE);
    await page.getByRole("button", { name: "Form Editor", exact: true }).first().click({ timeout: 60_000 });
    const field = page.getByRole("textbox", { name: "notes" }).first();
    await expect(field).toHaveValue("He go to the bank every morning.", { timeout: 60_000 });

    const hint = page.getByRole("button", { name: "1 grammar suggestion" });
    await expect(hint).toBeVisible({ timeout: 15_000 });
    await hint.click();
    await page.getByRole("button", { name: "goes", exact: true }).click();
    await expect(field).toHaveValue("He goes to the bank every morning.");
  });
});
