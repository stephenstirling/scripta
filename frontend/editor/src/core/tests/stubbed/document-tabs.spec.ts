import path from "path";
import type { Page } from "@playwright/test";
import { test, expect } from "@app/tests/helpers/stub-test-base";

const FIXTURES = path.join(import.meta.dirname, "../test-fixtures");
const LONG_PDF = path.join(FIXTURES, "big-sample.pdf"); // 80 pages
const SHORT_PDF = path.join(FIXTURES, "multi-page-sample.pdf"); // 3 pages

const tabs = (page: Page) => page.locator(".title-bar-tab");
const tabNamed = (page: Page, name: string) => tabs(page).filter({ has: page.locator(`button[title="${name}"]`) });

/** The page index whose top is closest to the top of the visible viewer. */
async function topVisiblePage(page: Page): Promise<number> {
  return page.evaluate(() => {
    let best = { index: -1, distance: Number.POSITIVE_INFINITY };
    for (const el of document.querySelectorAll<HTMLElement>("[data-page-index]")) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= window.innerHeight) continue;
      const distance = Math.abs(rect.top);
      if (distance < best.distance) best = { index: Number(el.dataset.pageIndex), distance };
    }
    return best.index;
  });
}

async function openBoth(page: Page) {
  await page.locator('input[type="file"]').first().setInputFiles([LONG_PDF, SHORT_PDF]);
  await expect(tabs(page)).toHaveCount(2, { timeout: 30_000 });
}

async function showTab(page: Page, name: string) {
  // Clicked until it takes: just after the files are added the workbench is still settling on its own view.
  await expect(async () => {
    await tabNamed(page, name).locator('button[role="tab"]').click();
    await expect(page.locator('[data-page-index="0"]').first()).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
}

/** Scrolls the viewer (pages are virtualised, so only those near the view exist) down to roughly a page. */
async function scrollToPageIndex(page: Page, index: number) {
  await page.evaluate((target) => {
    const first = document.querySelector<HTMLElement>("[data-page-index]");
    let scroller: HTMLElement | null = first?.parentElement ?? null;
    while (
      scroller &&
      !(scroller.scrollHeight > scroller.clientHeight + 10 && getComputedStyle(scroller).overflowY !== "visible")
    )
      scroller = scroller.parentElement;
    if (!first || !scroller) throw new Error("no viewer scroller");
    scroller.scrollTop = (first.getBoundingClientRect().height + 8) * target;
  }, index);
}

test.describe("Document tabs", () => {
  test("a document reopens at the page it was left on", async ({ page }) => {
    await openBoth(page);
    await showTab(page, "big-sample.pdf");
    await page.waitForTimeout(1_500);
    await scrollToPageIndex(page, 19);
    await page.waitForTimeout(1_000);
    const leftAt = await topVisiblePage(page);
    expect(leftAt).toBeGreaterThanOrEqual(18);

    await showTab(page, "multi-page-sample.pdf");
    await page.waitForTimeout(1_000);
    expect(await topVisiblePage(page)).toBeLessThanOrEqual(1);

    await showTab(page, "big-sample.pdf");
    await expect.poll(() => topVisiblePage(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(leftAt - 1);
    expect(await topVisiblePage(page)).toBeLessThanOrEqual(leftAt + 1);
  });

  test("Ctrl+Tab moves between documents and Ctrl+W closes one", async ({ page }) => {
    await openBoth(page);
    await showTab(page, "big-sample.pdf");
    const active = () => page.locator(".title-bar-tab[data-active] button[role='tab']").getAttribute("title");
    await page.keyboard.press("Control+Tab");
    await expect.poll(active).toBe("multi-page-sample.pdf");
    await page.keyboard.press("Control+Shift+Tab");
    await expect.poll(active).toBe("big-sample.pdf");
    await page.keyboard.press("Control+F4");
    await expect(tabs(page)).toHaveCount(1);
    await expect.poll(active).toBe("multi-page-sample.pdf");
  });

  test("a middle click closes a tab", async ({ page }) => {
    await openBoth(page);
    await tabNamed(page, "multi-page-sample.pdf").click({ button: "middle" });
    await expect(tabs(page)).toHaveCount(1);
    await expect(tabNamed(page, "big-sample.pdf")).toHaveCount(1);
  });

  test("tabs can be dragged into a new order", async ({ page }) => {
    await openBoth(page);
    const names = () =>
      tabs(page)
        .locator("button[role='tab']")
        .evaluateAll((els) => els.map((el) => el.getAttribute("title")));
    const before = await names();
    const first = tabs(page).nth(0);
    const second = tabs(page).nth(1);
    const box = await second.boundingBox();
    if (!box) throw new Error("second tab has no box");
    await first.dragTo(second, { targetPosition: { x: box.width - 4, y: box.height / 2 } });
    await expect.poll(names).toEqual([before[1], before[0]]);
  });
});
