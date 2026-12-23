import { FileId, ScriptaFileStub } from "@app/types/fileContext";
import { hostOriginOf } from "@app/services/hostFileOrigins";

// Seam for settling a stored record against wherever it came from. Core owns
// when a record is reconciled - on open, and when a source reports a change -
// and nothing about what "current" means. Records are never reconciled here:
// the stored copy is what opens. A file the Windows launcher opened does keep
// its path and last-write time, which is all Save needs to write back to it.

/** The workbench access a reconciler needs to settle a record in place. */
export interface ReconcilePort {
  getStub(fileId: FileId): ScriptaFileStub | undefined;
  listStubs(): ScriptaFileStub[];
  /** Publish bytes for a record already in state. */
  putFile(fileId: FileId, file: File): void;
  updateStub(fileId: FileId, updates: Partial<ScriptaFileStub>): void;
  dropFile(fileId: FileId): void;
  /** Re-derive page data and thumbnails from the bytes now published. Every
   *  path that replaces a record's content owes this: the cached page data
   *  describes the old bytes, and the editors lay out from it. */
  reprocessFile(fileId: FileId): void;
}

/** What to do with a stored record before the workbench serves it. */
export interface OpenDecision {
  /** Bytes fresher than the ones storage holds. */
  file?: File;
  updates?: Partial<ScriptaFileStub>;
  /** The record's source is gone and it held nothing the source did not. */
  drop?: boolean;
  /** Whether the cached page data now describes bytes that have moved on. */
  contentReplaced?: boolean;
  /** Runs once the bytes and the updates are both in state. Anything that asks
   *  the user belongs here: answering against a record still being published
   *  loses the answer to the publish that lands after it. */
  afterPublish?: () => void;
}

/** Of a stub update, the fields worth mirroring into storage because they
 *  describe the record's source rather than its content. Null where a record
 *  has no source and the stored copy is written whole. */
export function persistedSourceFields(
  updates: Partial<ScriptaFileStub>,
): Partial<ScriptaFileStub> | null {
  const fields: Partial<ScriptaFileStub> = {};
  if ("localFilePath" in updates) fields.localFilePath = updates.localFilePath;
  if ("diskSyncedModifiedMs" in updates)
    fields.diskSyncedModifiedMs = updates.diskSyncedModifiedMs;
  return Object.keys(fields).length > 0 ? fields : null;
}

/** Source-link fields a derived file inherits from the file it was made from,
 *  given that deriving it wrote nothing back to that source. */
export function inheritedSourceLink(
  _sourceStub: ScriptaFileStub,
): Partial<ScriptaFileStub> {
  return {};
}

/** Fields recording the source a newly added file was read from.
 * Empty for a file that didn't come from the launcher (dropped, pasted, made). */
export async function sourceLinkForNewFile(
  file: File,
): Promise<Partial<ScriptaFileStub>> {
  const origin = hostOriginOf(file);
  return origin
    ? { localFilePath: origin.path, diskSyncedModifiedMs: origin.modified }
    : {};
}

/** Settle one stored record against its source before the workbench serves it. */
export async function reconcileBeforeOpen(
  _stub: ScriptaFileStub,
  _port: ReconcilePort,
): Promise<OpenDecision> {
  return {};
}

/** Something changed at these source locations; settle every open record that
 *  came from one of them. */
export async function reconcileOpenFiles(
  _locations: string[],
  _port: ReconcilePort,
): Promise<void> {}

/** A record was just written back to the source it came from.
 *  @param applyUpdates stamps late-arriving fields, e.g. a re-read baseline. */
export function noteFileSaved(
  _fileId: FileId,
  _updates: Partial<ScriptaFileStub>,
  _applyUpdates: (updates: Partial<ScriptaFileStub>) => void,
): void {}

/** A record is leaving the workbench; abandon anything pending against it. */
export function forgetFile(_fileId: FileId): void {}
