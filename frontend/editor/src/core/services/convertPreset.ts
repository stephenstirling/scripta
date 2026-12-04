/**
 * A conversion another part of the app asks the Convert tool to set up, such as "make this
 * PDF/A-2b again", or "make these into PDFs" from Explorer. Held until Convert takes it, whether
 * Convert is already open or opens next.
 */
export type ConvertPreset = { toExtension: "pdfa" | "pdfx"; outputFormat: string } | { toExtension: "pdf" };

let pending: ConvertPreset | null = null;
const listeners = new Set<() => void>();

export function requestConvertPreset(preset: ConvertPreset): void {
  pending = preset;
  listeners.forEach((listener) => listener());
}

/** The waiting preset, removed so it is applied once. */
export function takeConvertPreset(): ConvertPreset | null {
  const preset = pending;
  pending = null;
  return preset;
}

export function onConvertPreset(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
