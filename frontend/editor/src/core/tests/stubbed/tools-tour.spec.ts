import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@app/tests/helpers/stub-test-base";

const SAMPLE_PDF = path.join(import.meta.dirname, "../test-fixtures/sample.pdf");

/**
 * The Tools Tour, started from Settings > About as a person would: every step appears, points at something on
 * screen, speaks as a desktop program, and the tour reaches its end.
 */

const WEBSITE_WORDS = /\b(upload\w*|download\w*|quick access|browser\w*|tabs?)\b/i;

test("the Tools Tour runs from start to finish, pointing at what's on screen", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  // The harness turns onboarding off for other tests; a tour started by hand still needs it on.
  await page.addInitScript(() => sessionStorage.removeItem("onboarding::bypass-all"));
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.route("**/api/v1/general/crop", async (route) =>
    route.fulfill({ status: 200, contentType: "application/pdf", body: await fs.promises.readFile(SAMPLE_PDF) }),
  );

  await page.goto("/settings/about");
  await page.getByRole("button", { name: "Start" }).first().click();

  const popover = page.locator(".reactour__popover").first();
  const steps: string[] = [];
  for (let step = 0; step < 30; step++) {
    await expect(popover).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(800);
    const text = ((await popover.textContent()) ?? "").replace(/\s+/g, " ").replace(/^×/, "").trim();
    steps.push(text);
    expect(text, `step ${step}`).not.toMatch(WEBSITE_WORDS);

    if (text.startsWith("Add files")) {
      const addFiles = page.locator('[data-tour="add-files"]');
      await expect(addFiles).toBeVisible();
      expect((await addFiles.boundingBox())?.width ?? 0).toBeGreaterThan(20);
    }

    const finish = popover.getByRole("button", { name: "Finish" });
    if (await finish.isVisible()) {
      await finish.click();
      break;
    }
    await popover.getByRole("button", { name: "Next" }).click();
  }

  expect(steps.length).toBeGreaterThanOrEqual(10);
  expect(steps.at(-1)).toContain("To take this tour again");
  await expect(popover).toBeHidden();
  expect(errors).toEqual([]);
});
