import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadFile, linkToSaved } from "@app/services/downloadService";

const asked = vi.hoisted(() => ({ answer: true, calls: [] as string[] }));
const toasts = vi.hoisted(() => [] as string[]);

vi.mock("@app/components/shared/saving/saveProblemPrompt", () => ({
  askToSaveAs: async (reason: string) => {
    asked.calls.push(reason);
    return asked.answer;
  },
}));
vi.mock("@app/components/shared/saving/savedToast", () => ({
  showSavedToast: (path: string) => toasts.push(path),
}));

const pdf = new Blob(["%PDF-1.7"], { type: "application/pdf" });
let replies: object[] = [];
let sent: { mode: string; name: string; path?: string; modified?: number }[] = [];

beforeEach(() => {
  asked.answer = true;
  asked.calls = [];
  toasts.length = 0;
  sent = [];
  (window as unknown as { chrome: unknown }).chrome = {
    webview: { postMessage: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      expect(url.startsWith("https://scripta.save/?m=")).toBe(true);
      expect(init?.method).toBe("POST");
      sent.push(JSON.parse(decodeURIComponent(url.split("?m=")[1])));
      return new Response(JSON.stringify(replies.shift()), { status: 200 });
    }),
  );
});

afterEach(() => {
  delete (window as unknown as { chrome?: unknown }).chrome;
  vi.unstubAllGlobals();
});

describe("saving in Scripta's window", () => {
  it("writes a document opened from a file back over it, with the time it was opened", async () => {
    replies = [{ status: "saved", path: "C:\\Docs\\report.pdf", modified: 200 }];
    const result = await downloadFile({
      data: pdf,
      filename: "report.pdf",
      localPath: "C:\\Docs\\report.pdf",
      localModified: 100,
    });

    expect(sent).toEqual([{ mode: "save", name: "report.pdf", path: "C:\\Docs\\report.pdf", modified: 100 }]);
    expect(result).toEqual({ savedPath: "C:\\Docs\\report.pdf", savedModified: 200 });
    expect(toasts).toEqual(["C:\\Docs\\report.pdf"]);
  });

  it("asks where with Save as for a document with no file yet", async () => {
    replies = [{ status: "saved", path: "C:\\Docs\\Untitled.pdf", modified: 1 }];
    await downloadFile({ data: pdf, filename: "Untitled.pdf" });

    expect(sent).toEqual([{ mode: "saveAs", name: "Untitled.pdf" }]);
  });

  it("explains a refused save and saves where Save as says", async () => {
    replies = [
      { status: "refused", reason: "readOnly", path: "C:\\Docs\\report.pdf" },
      { status: "saved", path: "D:\\Copies\\report.pdf", modified: 5 },
    ];
    const result = await downloadFile({
      data: pdf,
      filename: "report.pdf",
      localPath: "C:\\Docs\\report.pdf",
      localModified: 100,
    });

    expect(asked.calls).toEqual(["readOnly"]);
    expect(sent[1]).toEqual({ mode: "saveAs", name: "report.pdf", path: "C:\\Docs\\report.pdf" });
    expect(result.savedPath).toBe("D:\\Copies\\report.pdf");
  });

  it("saves nothing when the refusal is let go", async () => {
    asked.answer = false;
    replies = [{ status: "refused", reason: "inUse", path: "C:\\Docs\\report.pdf" }];
    const result = await downloadFile({ data: pdf, filename: "report.pdf", localPath: "C:\\Docs\\report.pdf" });

    expect(result).toEqual({ cancelled: true });
    expect(sent).toHaveLength(1);
    expect(toasts).toEqual([]);
  });

  it("reports a cancelled Save as as cancelled, with no message", async () => {
    replies = [{ status: "cancelled" }];
    expect(await downloadFile({ data: pdf, filename: "a.pdf" })).toEqual({ cancelled: true });
    expect(toasts).toEqual([]);
  });

  it("treats a launcher that doesn't answer as a failed save and offers Save as", async () => {
    asked.answer = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 500 })),
    );
    await downloadFile({ data: pdf, filename: "a.pdf", localPath: "C:\\a.pdf" });

    expect(asked.calls).toEqual(["failed"]);
  });
});

describe("in a browser", () => {
  it("still downloads, with nothing sent to a launcher", async () => {
    delete (window as unknown as { chrome?: unknown }).chrome;
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    await downloadFile({ data: pdf, filename: "a.pdf" });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("after a save", () => {
  it("links the document to the saved file, under its new name", () => {
    expect(linkToSaved({ savedPath: "D:\\Copies\\Contract.pdf", savedModified: 9 })).toEqual({
      localFilePath: "D:\\Copies\\Contract.pdf",
      diskSyncedModifiedMs: 9,
      isDirty: false,
      name: "Contract.pdf",
    });
  });

  it("changes nothing when nothing was saved", () => {
    expect(linkToSaved({ cancelled: true })).toBeNull();
    // A browser download reports the path it was given, but nothing was written there.
    expect(linkToSaved({ savedPath: "C:\\a.pdf" })).toBeNull();
  });
});
