import fs from "fs";
import path from "path";
import type { Page, Route } from "@playwright/test";
import { test, expect } from "@app/tests/helpers/stub-test-base";

/**
 * Save and Save as in Scripta's window, with the launcher played by this test: a stand-in for WebView2's
 * `chrome.webview`, and the launcher's addresses (https://scripta.files, https://scripta.save) answered here. The
 * launcher's own side is tested in launcher/Scripta.Tests.
 */

const SAMPLE_PDF = path.join(import.meta.dirname, "../test-fixtures/sample.pdf");
const CORS = { "Access-Control-Allow-Origin": "*" };

interface SaveRequest {
  mode: string;
  name: string;
  path?: string;
  modified?: number;
  bytes: number;
}

/** The fake launcher: what the page asked to save, and the answers to give, in order. */
async function fakeLauncher(page: Page) {
  const saves: SaveRequest[] = [];
  const replies: object[] = [];
  const downloads: string[] = [];
  page.on("download", (download) => downloads.push(download.suggestedFilename()));

  await page.addInitScript(() => {
    const listeners: ((event: MessageEvent) => void)[] = [];
    const posted: unknown[] = [];
    Object.assign(window, {
      __posted: posted,
      __hostSend: (data: unknown) => listeners.forEach((listener) => listener(new MessageEvent("message", { data }))),
    });
    (window as unknown as { chrome: unknown }).chrome = {
      webview: {
        postMessage: (message: unknown) => posted.push(message),
        addEventListener: (_: string, listener: (event: MessageEvent) => void) => listeners.push(listener),
        removeEventListener: (_: string, listener: (event: MessageEvent) => void) => {
          const at = listeners.indexOf(listener);
          if (at >= 0) listeners.splice(at, 1);
        },
      },
    };
  });

  await page.route("https://scripta.files/**", (route: Route) =>
    route.fulfill({
      status: 200,
      headers: { ...CORS, "Content-Type": "application/pdf" },
      body: fs.readFileSync(SAMPLE_PDF),
    }),
  );
  await page.route("https://scripta.save/**", (route: Route) => {
    const request = route.request();
    if (request.method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: { ...CORS, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "*" },
      });
    const description = JSON.parse(new URL(request.url()).searchParams.get("m") ?? "{}");
    saves.push({ ...description, bytes: request.postDataBuffer()?.length ?? 0 });
    return route.fulfill({
      status: 200,
      headers: { ...CORS, "Content-Type": "application/json" },
      body: JSON.stringify(replies.shift() ?? { status: "cancelled" }),
    });
  });
  return { saves, replies, downloads };
}

async function home(page: Page) {
  await page.goto("/");
  await expect(page.locator(".landing-actions-enter")).toBeVisible({
    timeout: 30_000,
  });
}

async function viewerShows(page: Page) {
  await expect(page.locator('[data-page-index="0"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForTimeout(1_000);
}

/** As a PDF double-clicked in Explorer arrives: with its path and last-write time. */
async function openFromExplorer(page: Page, filePath: string, modified: number) {
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __posted: { type?: string }[] }).__posted.some((message) => message?.type === "scripta.ready"),
      ),
    )
    .toBe(true);
  await page.evaluate(
    ({ filePath, modified }) =>
      (window as unknown as { __hostSend: (data: unknown) => void }).__hostSend({
        type: "scripta.openFiles",
        mode: "open",
        files: [
          {
            name: filePath.split("\\").pop(),
            url: "https://scripta.files/token",
            path: filePath,
            modified,
          },
        ],
      }),
    { filePath, modified },
  );
  await viewerShows(page);
}

test("Ctrl+S writes a file opened from Explorer back over it, with no download", async ({ page }) => {
  const launcher = await fakeLauncher(page);
  await home(page);
  await openFromExplorer(page, "C:\\Docs\\report.pdf", 111);

  launcher.replies.push({ status: "saved", path: "C:\\Docs\\report.pdf", modified: 222 });
  await page.keyboard.press("Control+s");

  await expect.poll(() => launcher.saves.length).toBe(1);
  expect(launcher.saves[0]).toMatchObject({
    mode: "save",
    name: "report.pdf",
    path: "C:\\Docs\\report.pdf",
    modified: 111,
  });
  expect(launcher.saves[0].bytes).toBeGreaterThan(1000);
  await expect(page.getByText("Saved to C:\\Docs")).toBeVisible();
  await expect(page.getByRole("button", { name: "Show in folder" })).toBeVisible();

  // The next save checks against the time this one left the file with.
  launcher.replies.push({ status: "saved", path: "C:\\Docs\\report.pdf", modified: 333 });
  await page.keyboard.press("Control+s");
  await expect.poll(() => launcher.saves.length).toBe(2);
  expect(launcher.saves[1]).toMatchObject({ mode: "save", modified: 222 });
  expect(launcher.downloads).toEqual([]);
});

test("a document with no file yet asks where with Save as", async ({ page }) => {
  const launcher = await fakeLauncher(page);
  await home(page);
  await page.locator('input[type="file"]').first().setInputFiles(SAMPLE_PDF);
  await viewerShows(page);

  await page.keyboard.press("Control+s");
  await expect.poll(() => launcher.saves.length).toBe(1);
  expect(launcher.saves[0]).toMatchObject({ mode: "saveAs", name: "sample.pdf" });
  expect(launcher.saves[0].path).toBeUndefined();
  expect(launcher.downloads).toEqual([]);
});

test("a refused save says why, and Save as saves elsewhere and becomes the file", async ({ page }) => {
  const launcher = await fakeLauncher(page);
  await home(page);
  await openFromExplorer(page, "C:\\Docs\\report.pdf", 111);

  launcher.replies.push(
    { status: "refused", reason: "readOnly", path: "C:\\Docs\\report.pdf" },
    { status: "saved", path: "D:\\Copies\\report copy.pdf", modified: 5 },
  );
  await page.keyboard.press("Control+s");

  const dialog = page.getByRole("dialog", { name: "Couldn't save" });
  await expect(dialog).toContainText("report.pdf is read-only");
  await dialog.getByRole("button", { name: "Save as…" }).click();
  await expect.poll(() => launcher.saves.length).toBe(2);
  expect(launcher.saves[1]).toMatchObject({ mode: "saveAs" });
  await expect(page.getByText("Saved to D:\\Copies")).toBeVisible();

  // Like any Windows program, the document is now the file it was saved as.
  launcher.replies.push({ status: "saved", path: "D:\\Copies\\report copy.pdf", modified: 6 });
  await page.keyboard.press("Control+s");
  await expect.poll(() => launcher.saves.length).toBe(3);
  expect(launcher.saves[2]).toMatchObject({
    mode: "save",
    path: "D:\\Copies\\report copy.pdf",
    modified: 5,
  });
});

test("cancelling a refused save writes nothing", async ({ page }) => {
  const launcher = await fakeLauncher(page);
  await home(page);
  await openFromExplorer(page, "C:\\Docs\\report.pdf", 111);

  launcher.replies.push({ status: "refused", reason: "changed", path: "C:\\Docs\\report.pdf" });
  await page.keyboard.press("Control+s");
  const dialog = page.getByRole("dialog", { name: "Couldn't save" });
  await expect(dialog).toContainText("changed by another program");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect(dialog).toBeHidden();
  expect(launcher.saves).toHaveLength(1);
  await expect(page.getByText(/^Saved to/)).toHaveCount(0);
});

test("cancelling Save as writes nothing, and the next Ctrl+S asks again", async ({ page }) => {
  const launcher = await fakeLauncher(page);
  await home(page);
  await page.locator('input[type="file"]').first().setInputFiles(SAMPLE_PDF);
  await viewerShows(page);

  launcher.replies.push({ status: "cancelled" });
  await page.keyboard.press("Control+s");
  await expect.poll(() => launcher.saves.length).toBe(1);
  await page.waitForTimeout(500);
  await expect(page.getByText(/^Saved to/)).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Couldn't save" })).toHaveCount(0);

  await page.keyboard.press("Control+s");
  await expect.poll(() => launcher.saves.length).toBe(2);
  expect(launcher.saves[1]).toMatchObject({ mode: "saveAs", name: "sample.pdf" });
  expect(launcher.downloads).toEqual([]);
});
