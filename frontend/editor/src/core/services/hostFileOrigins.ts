/**
 * Where a file the launcher handed over came from: its path and last-write time (Unix ms). Kept with the File
 * object until it is added to the workbench, which copies them onto its record (sourceLinkForNewFile) so Save
 * can write back to it.
 */
export interface HostFileOrigin {
  path: string;
  modified: number;
}

const origins = new WeakMap<File, HostFileOrigin>();

export function rememberHostOrigin(file: File, origin: HostFileOrigin): void {
  origins.set(file, origin);
}

export function hostOriginOf(file: File): HostFileOrigin | undefined {
  return origins.get(file);
}

/** A file the launcher offers: a url serving its bytes to this page, and where it is when the launcher says. */
export interface HostFile {
  name: string;
  url: string;
  path?: string;
  /** Last-write time, Unix ms. */
  modified?: number;
}

/** Reads a file the launcher offers, keeping where it came from for Save. */
export async function readHostFile(file: HostFile): Promise<File> {
  const response = await fetch(file.url);
  if (!response.ok) throw new Error(`${file.name}: ${response.status}`);
  const blob = await response.blob();
  // The host labels only PDFs and pictures; anything else is recognised by its name.
  const type = blob.type === "application/octet-stream" ? "" : blob.type;
  const opened = new File([blob], file.name, { type });
  if (typeof file.path === "string" && typeof file.modified === "number") {
    rememberHostOrigin(opened, { path: file.path, modified: file.modified });
  }
  return opened;
}
