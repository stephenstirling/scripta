import fs from "node:fs";
import path from "path";
import type { Page } from "@playwright/test";
import { test, expect } from "@app/tests/helpers/stub-test-base";

/**
 * What a tool's result panel shows and offers: a name of its own, the kind of file in words, Compress's size before
 * and after, and Save as, which asks where (here the launcher is played by the test) and never names the original.
 */

const FIXTURES = path.join(import.meta.dirname, "../test-fixtures");
const BIG_PDF = path.join(FIXTURES, "big-sample.pdf");
const SMALL_PDF = path.join(FIXTURES, "sample.pdf");
const CORS = { "Access-Control-Allow-Origin": "*" };

/** The launcher's saving address, answering Cancel; returns what the page asked to save. */
async function fakeLauncher(page: Page) {
  const saves: { mode: string; name: string; path?: string }[] = [];
  await page.addInitScript(() => {
    (window as unknown as { chrome: unknown }).chrome = {
      webview: { postMessage: () => {}, addEventListener: () => {}, removeEventListener: () => {} },
    };
  });
  await page.route("https://scripta.save/**", (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: { ...CORS, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "*" },
      });
    saves.push(JSON.parse(new URL(route.request().url()).searchParams.get("m") ?? "{}"));
    return route.fulfill({
      status: 200,
      headers: { ...CORS, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    });
  });
  return saves;
}

test("Compress names its result, shows the size before and after, and saves it with Save as", async ({ page }) => {
  const saves = await fakeLauncher(page);
  await page.route("**/api/v1/misc/compress-pdf", async (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/pdf",
      body: await fs.promises.readFile(SMALL_PDF),
      headers: { "Content-Disposition": 'attachment; filename="big-sample.pdf"' },
    }),
  );

  await page.goto("/editor");
  await page.locator('input[type="file"]').first().setInputFiles(BIG_PDF);
  await expect(page.locator('[data-page-index="0"]').first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Compress", exact: true }).first().click();
  await page.getByRole("button", { name: "Compress", exact: true }).first().click();

  const panel = page.getByTestId("review-panel-container");
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel).toContainText("big-sample compressed.pdf");
  await expect(panel.getByTestId("result-kind")).toHaveText("PDF");
  await expect(panel).not.toContainText("application/pdf");
  await expect(panel.getByTestId("result-size-before")).toHaveText("Before: 297.72 KB");
  await expect(panel.getByTestId("result-size-after")).toContainText("% smaller)");

  const save = page.getByTestId("download-result-button");
  await expect(save).toHaveText("Save as…");
  await save.click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toMatchObject({ mode: "saveAs", name: "big-sample compressed.pdf" });
  expect(saves[0].path).toBeUndefined();
});
