import path from "path";
import type { Page } from "@playwright/test";
import { test, expect } from "@app/tests/helpers/stub-test-base";

const SAMPLE_PDF = path.join(
  import.meta.dirname,
  "../test-fixtures/sample.pdf",
);

const SHAPES =
  '[data-page-index="0"] svg :is(path, polyline, line, rect, ellipse, polygon)';
const TEXT_MENU = ".embedpdf-text-selection-menu";
const SELECTION_RECTS = ".pdf-selection-layer > div:first-child > div";

async function loadViewer(page: Page) {
  await page.goto("/");
  await expect(page.locator(".landing-actions-enter")).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('input[type="file"]').first().setInputFiles(SAMPLE_PDF);
  const firstPage = page.locator('[data-page-index="0"]').first();
  await expect(firstPage).toBeVisible({ timeout: 30_000 });
  await expect(firstPage.locator(".pdf-selection-layer")).toBeAttached({
    timeout: 15_000,
  });
  await page.waitForTimeout(2_000);
  return firstPage;
}

/** A drag across the middle of the first page, where the sample has text. */
async function dragAcrossPage(page: Page) {
  const box = await page.locator('[data-page-index="0"]').first().boundingBox();
  if (!box) throw new Error("first page has no box");
  const x = box.x + box.width * 0.2;
  const y = box.y + box.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) {
    await page.mouse.move(x + i * 8, y + i * 2 + (i % 4) * 6);
  }
  await page.mouse.up();
}

async function clickOutline(page: Page) {
  const box = await page.locator('[data-page-index="0"]').first().boundingBox();
  if (!box) throw new Error("first page has no box");
  const x = box.x + box.width * 0.2;
  const y = box.y + box.height * 0.3;
  for (const [dx, dy] of [
    [0, 0],
    [120, 0],
    [60, 60],
  ]) {
    await page.mouse.click(x + dx, y + dy);
  }
  await page.mouse.dblclick(x + 60, y + 60);
}

async function expectDrawnNotSelected(page: Page, shapesBefore: number) {
  await expect
    .poll(() => page.locator(SHAPES).count(), { timeout: 10_000 })
    .toBeGreaterThan(shapesBefore);
  await expect(page.locator(TEXT_MENU)).toHaveCount(0);
  await expect(page.locator(SELECTION_RECTS)).toHaveCount(0);
}

test.describe("drawing tools draw instead of selecting text", () => {
  test.setTimeout(120_000);

  test("Draw in the viewer toolbar", async ({ page }) => {
    await loadViewer(page);
    await page.getByRole("button", { name: "Draw", exact: true }).first().click();
    const before = await page.locator(SHAPES).count();
    await dragAcrossPage(page);
    await expectDrawnNotSelected(page, before);
  });

  for (const tool of [
    { label: "Pen" },
    { label: "Freehand Highlighter" },
    { label: "Square" },
    { label: "Circle" },
    { label: "Line" },
    { label: "Polygon", clicks: true },
  ]) {
    test(`${tool.label} in the Annotate panel`, async ({ page }) => {
      await loadViewer(page);
      await page.getByText("Annotate", { exact: true }).first().click();
      const button = page.locator(`button[aria-label="${tool.label}"]`).first();
      await expect(button).toBeVisible({ timeout: 10_000 });
      await button.click();
      const before = await page.locator(SHAPES).count();
      if (tool.clicks) await clickOutline(page);
      else await dragAcrossPage(page);
      await expectDrawnNotSelected(page, before);
    });
  }

  test("a drawn signature goes on the page", async ({ page }) => {
    await loadViewer(page);
    await page.getByText("Sign", { exact: true }).first().click();
    await page
      .locator("button:visible, [role=button]:visible")
      .filter({ hasText: /^Draw$/ })
      .last()
      .click();
    const dialog = page.getByRole("dialog");
    const pad = dialog.locator("canvas").first();
    await expect(pad).toBeVisible();
    const box = await pad.boundingBox();
    if (!box) throw new Error("signature pad has no box");
    await page.mouse.move(box.x + 30, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 30; i++) {
      await page.mouse.move(
        box.x + 30 + i * 8,
        box.y + box.height / 2 + Math.sin(i / 3) * 25,
      );
    }
    await page.mouse.up();
    const inked = await pad.evaluate((canvas: HTMLCanvasElement) => {
      const data = canvas
        .getContext("2d")!
        .getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0) count++;
      return count;
    });
    expect(inked).toBeGreaterThan(0);

    await page.getByRole("button", { name: "Use signature" }).click();
    await expect(dialog).toBeHidden();
    // Placement arms a moment after the dialog closes; a click before then lands on nothing.
    await expect(page.getByText(/Click the page to place/)).toBeVisible({
      timeout: 10_000,
    });
    const images = page.locator('[data-page-index="0"] img');
    const before = await images.count();
    const pageBox = await page
      .locator('[data-page-index="0"]')
      .first()
      .boundingBox();
    if (!pageBox) throw new Error("first page has no box");
    await page.mouse.move(pageBox.x + pageBox.width * 0.3, pageBox.y + pageBox.height * 0.4);
    await page.mouse.click(pageBox.x + pageBox.width * 0.3, pageBox.y + pageBox.height * 0.4);
    await expect.poll(() => images.count(), { timeout: 10_000 }).toBeGreaterThan(before);
    await expect(page.locator(TEXT_MENU)).toHaveCount(0);
  });
});
