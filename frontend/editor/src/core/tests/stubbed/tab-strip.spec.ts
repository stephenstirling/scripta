import fs from "fs";
import path from "path";
import type { Page } from "@playwright/test";
import { test, expect } from "@app/tests/helpers/stub-test-base";

// How the document tabs look and behave: the active one is obvious in light and dark (with the contrast the design
// promises), unsaved ones carry a dot, long names shorten, the active tab stays in view, and the keys work.

const SAMPLE = fs.readFileSync(path.join(import.meta.dirname, "../test-fixtures/sample.pdf"));
const CORS = { "Access-Control-Allow-Origin": "*" };

const tabs = (page: Page) => page.locator(".title-bar-tab");
const activeName = (page: Page) =>
  page.locator(".title-bar-tab[data-active] button[role='tab']").getAttribute("title");

/** Opens PDFs with these names through the page's own file input, as dropping them would. */
async function open(page: Page, names: string[]) {
  await page.locator('input[type="file"]').first().setInputFiles(
    names.map((name) => ({ name, mimeType: "application/pdf", buffer: SAMPLE })),
  );
  await expect(tabs(page)).toHaveCount(names.length, { timeout: 30_000 });
}

async function choose(page: Page, name: string) {
  await expect(async () => {
    await page.locator(`.title-bar-tab button[title="${name}"]`).click();
    expect(await activeName(page)).toBe(name);
  }).toPass({ timeout: 15_000 });
}

interface TabLook {
  activeText: number[];
  activeBg: number[];
  activeWeight: number;
  accent: number[];
  otherText: number[];
  otherWeight: number;
  rowBg: number[];
}

/** The colours the browser computed, as sRGB 0-255 (Chrome reports color-mix() results as color(srgb …)). */
async function look(page: Page): Promise<TabLook> {
  return page.evaluate(() => {
    const rgb = (value: string): number[] => {
      const srgb = value.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/);
      if (srgb) return srgb.slice(1, 4).map((n) => Math.round(Number(n) * 255));
      const plain = value.match(/rgba?\(([\d.]+),? ([\d.]+),? ([\d.]+)/);
      if (plain) return plain.slice(1, 4).map(Number);
      throw new Error(`Can't read colour ${value}`);
    };
    const active = document.querySelector<HTMLElement>(".title-bar-tab[data-active]")!;
    const other = document.querySelector<HTMLElement>(".title-bar-tab:not([data-active])")!;
    const row = document.querySelector<HTMLElement>(".title-bar-row--tabs")!;
    const css = (el: Element, pseudo?: string) => getComputedStyle(el, pseudo);
    return {
      activeText: rgb(css(active).color),
      activeBg: rgb(css(active).backgroundColor),
      activeWeight: Number(css(active.querySelector("button")!).fontWeight),
      accent: rgb(css(active, "::before").backgroundColor),
      otherText: rgb(css(other).color),
      otherWeight: Number(css(other.querySelector("button")!).fontWeight),
      rowBg: rgb(css(row).backgroundColor),
    };
  });
}

/** WCAG 2 contrast ratio between two sRGB colours. */
function contrast(a: number[], b: number[]): number {
  const luminance = ([r, g, b]: number[]) => {
    const [R, G, B] = [r, g, b].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * R + 0.7152 * G + 0.0722 * B;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test.describe("Document tab strip", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`the active tab stands out in ${scheme} mode, with readable text`, async ({ page }) => {
      await page.goto("/");
      await open(page, ["one.pdf", "two.pdf", "three.pdf"]);
      await choose(page, "two.pdf");
      const toggle = page.getByTestId("title-bar-theme-toggle");
      const isDark = () =>
        page.evaluate(() =>
          ["data-mantine-color-scheme", "data-theme"].some(
            (attribute) => document.documentElement.getAttribute(attribute) === "dark",
          ),
        );
      if ((await isDark()) !== (scheme === "dark")) await toggle.click();
      await expect.poll(isDark).toBe(scheme === "dark");
      await page.mouse.move(5, 300);
      await page.waitForTimeout(300);

      const tab = await look(page);
      // Text: 4.5:1 on both the active tab and the row behind the others.
      expect(contrast(tab.activeText, tab.activeBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tab.otherText, tab.rowBg)).toBeGreaterThanOrEqual(4.5);
      // The active tab's accent line stands 3:1 from the row the other tabs sit on.
      expect(contrast(tab.accent, tab.rowBg)).toBeGreaterThanOrEqual(3);
      expect(contrast(tab.accent, tab.activeBg)).toBeGreaterThanOrEqual(3);
      // Not colour alone: the active tab's text is bolder, and its text brighter than the others'.
      expect(tab.activeWeight).toBeGreaterThan(tab.otherWeight);
      expect(contrast(tab.activeText, tab.activeBg)).toBeGreaterThan(contrast(tab.otherText, tab.rowBg));
      // A clearly different background, lighter than the row in both modes.
      const sum = (c: number[]) => c[0] + c[1] + c[2];
      expect(sum(tab.activeBg)).toBeGreaterThan(sum(tab.rowBg) + 24);
      // It joins the toolbar row below: the same colour.
      const toolbarBg = await page.evaluate(() =>
        getComputedStyle(document.querySelector(".title-bar-row--toolbar")!.parentElement!).backgroundColor,
      );
      expect(await page.evaluate(() => getComputedStyle(document.querySelector(".title-bar-tab[data-active]")!).backgroundColor)).toBe(
        toolbarBg,
      );

      // Hovering another tab visibly changes it.
      const third = page.locator(".title-bar-tab").nth(2);
      const before = await third.evaluate((el) => getComputedStyle(el).backgroundColor);
      await third.hover();
      await expect.poll(() => third.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(before);
    });
  }

  test("a long name is shortened with ... and shown whole on hover", async ({ page }) => {
    await page.goto("/");
    const long = "Quarterly report for the northern region with appendices and notes.pdf";
    await open(page, [long]);
    const label = page.locator(".title-bar-tab button[role='tab']");
    await expect(label).toHaveAttribute("title", long);
    const shown = (await label.innerText()).trim();
    expect(shown).toContain("...");
    expect(shown.length).toBeLessThan(long.length);
    expect(shown.endsWith(".pdf")).toBe(true);
  });

  test("with many tabs the active one stays in view, and Ctrl+Tab / Ctrl+Shift+Tab move through them", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 600 });
    await page.goto("/");
    const names = Array.from({ length: 14 }, (_, i) => `Document number ${i + 1} with a longer name.pdf`);
    await open(page, names);
    await choose(page, names[0]);
    const inView = () =>
      page.evaluate(() => {
        const list = document.querySelector(".title-bar-tabs")!.getBoundingClientRect();
        const tab = document.querySelector(".title-bar-tab[data-active]")!.getBoundingClientRect();
        return tab.left >= list.left - 1 && tab.right <= list.right + 1;
      });
    expect(await page.evaluate(() => {
      const list = document.querySelector(".title-bar-tabs")!;
      return list.scrollWidth > list.clientWidth;
    })).toBe(true);

    await page.keyboard.press("Control+Shift+Tab"); // wraps round to the last
    await expect.poll(() => activeName(page)).toBe(names[13]);
    await expect.poll(inView).toBe(true);
    await page.keyboard.press("Control+Tab"); // and back to the first
    await expect.poll(() => activeName(page)).toBe(names[0]);
    await expect.poll(inView).toBe(true);
    for (let i = 1; i <= 5; i++) {
      await page.keyboard.press("Control+Tab");
      await expect.poll(() => activeName(page)).toBe(names[i]);
      await expect.poll(inView).toBe(true);
    }
  });

  test("a middle click closes a tab", async ({ page }) => {
    await page.goto("/");
    await open(page, ["keep.pdf", "close me.pdf"]);
    await page.locator('.title-bar-tab button[title="close me.pdf"]').click({ button: "middle" });
    await expect(tabs(page)).toHaveCount(1);
    await expect(page.locator(".title-bar-tab button[role='tab']")).toHaveAttribute("title", "keep.pdf");
  });

  test("in the Windows app an unsaved document has a dot, replaced by the close button on hover", async ({ page }) => {
    // The page talks to the Windows app through WebView2's message channel; a stand-in makes it think it's there.
    await page.addInitScript(() => {
      const listeners: ((event: MessageEvent) => void)[] = [];
      Object.assign(window, {
        __hostSend: (data: unknown) => listeners.forEach((listener) => listener(new MessageEvent("message", { data }))),
        __posted: [] as unknown[],
      });
      (window as unknown as { chrome: unknown }).chrome = {
        webview: {
          postMessage: (message: unknown) => (window as unknown as { __posted: unknown[] }).__posted.push(message),
          addEventListener: (_: string, listener: (event: MessageEvent) => void) => listeners.push(listener),
          removeEventListener: () => {},
        },
      };
    });
    await page.route("https://scripta.files/**", (route) =>
      route.fulfill({ status: 200, headers: { ...CORS, "Content-Type": "application/pdf" }, body: SAMPLE }),
    );
    await page.goto("/");
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { __posted: { type?: string }[] }).__posted.some((m) => m?.type === "scripta.ready"),
        ),
      )
      .toBe(true);

    // A PDF opened from disk is saved as it stands: no dot.
    await page.evaluate(() =>
      (window as unknown as { __hostSend: (data: unknown) => void }).__hostSend({
        type: "scripta.openFiles",
        mode: "open",
        files: [{ name: "on disk.pdf", url: "https://scripta.files/token", path: "C:\\Docs\\on disk.pdf", modified: 1 }],
      }),
    );
    await expect(tabs(page)).toHaveCount(1, { timeout: 30_000 });
    const saved = page.locator(".title-bar-tab").filter({ has: page.locator('button[title="on disk.pdf"]') });
    await expect(saved).not.toHaveAttribute("data-unsaved");
    await expect(saved.locator(".title-bar-tab__unsaved")).toHaveCount(0);

    // One that has never been saved to disk carries the dot, and says so to a screen reader.
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "not saved.pdf",
      mimeType: "application/pdf",
      buffer: SAMPLE,
    });
    const unsaved = page.locator(".title-bar-tab").filter({ has: page.locator('button[title="not saved.pdf"]') });
    await expect(unsaved).toHaveAttribute("data-unsaved", "true", { timeout: 30_000 });
    await expect(unsaved.locator("button[role='tab']")).toHaveAttribute("aria-description", /unsaved/i);
    await page.mouse.move(5, 400);
    await expect(unsaved.locator(".title-bar-tab__unsaved")).toBeVisible();
    await expect(unsaved.locator(".title-bar-tab__cross")).toBeHidden();

    // Hovering the tab swaps the dot for the close button.
    await unsaved.hover();
    await expect(unsaved.locator(".title-bar-tab__unsaved")).toBeHidden();
    await expect(unsaved.locator(".title-bar-tab__cross")).toBeVisible();
  });
});
