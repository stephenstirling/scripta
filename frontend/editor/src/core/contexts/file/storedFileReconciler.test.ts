import { describe, expect, it } from "vitest";
import type { ScriptaFileStub } from "@app/types/fileContext";
import type { FileId } from "@app/types/file";
import {
  persistedSourceFields,
  inheritedSourceLink,
  sourceLinkForNewFile,
  reconcileBeforeOpen,
} from "@app/contexts/file/storedFileReconciler";
import { rememberHostOrigin } from "@app/services/hostFileOrigins";

// Stored records are never reconciled, and only files the launcher opened get
// link fields: one put on a file with no original would make Save write over
// something that isn't there.

const stub = { id: "f1" as FileId, name: "a.pdf" } as ScriptaFileStub;

describe("reconciling records", () => {
  it("serves the stored copy untouched", async () => {
    await expect(
      reconcileBeforeOpen(stub, {
        getStub: () => undefined,
        listStubs: () => [],
        putFile: () => {},
        updateStub: () => {},
        dropFile: () => {},
        reprocessFile: () => {},
      }),
    ).resolves.toEqual({});
  });

  it("mirrors only the link to the original into storage", () => {
    expect(persistedSourceFields({ name: "b.pdf", isDirty: true })).toBe(null);
    expect(
      persistedSourceFields({
        name: "b.pdf",
        localFilePath: "C:/x.pdf",
        diskSyncedModifiedMs: 5,
      }),
    ).toEqual({ localFilePath: "C:/x.pdf", diskSyncedModifiedMs: 5 });
  });

  it("gives a derived file no link to inherit", () => {
    expect(inheritedSourceLink(stub)).toEqual({});
  });

  it("leaves a file that didn't come from the launcher unlinked", async () => {
    await expect(
      sourceLinkForNewFile(new File(["pdf"], "a.pdf")),
    ).resolves.toEqual({});
  });

  it("links a file the launcher opened to its path and last-write time", async () => {
    const file = new File(["pdf"], "a.pdf");
    rememberHostOrigin(file, { path: "C:\\Docs\\a.pdf", modified: 42 });
    await expect(sourceLinkForNewFile(file)).resolves.toEqual({
      localFilePath: "C:\\Docs\\a.pdf",
      diskSyncedModifiedMs: 42,
    });
  });
});
