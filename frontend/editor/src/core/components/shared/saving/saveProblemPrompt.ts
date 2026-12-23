import type { SaveRefusal } from "@app/services/hostSave";

export interface SaveProblem {
  reason: SaveRefusal;
  name: string;
  /** Answers the question: true to choose another place with Save as. */
  answer: (saveAs: boolean) => void;
}

type Listener = (problem: SaveProblem | null) => void;
let listener: Listener | null = null;

/** Lets SaveProblemDialog show the questions; one dialog is mounted for the whole app. */
export function listenForSaveProblems(next: Listener | null): void {
  listener = next;
}

/**
 * Explains why `name` couldn't be saved and asks whether to save it somewhere else. Resolves false when nothing is
 * mounted to ask, so a save never waits on a question nobody sees.
 */
export function askToSaveAs(reason: SaveRefusal, name: string): Promise<boolean> {
  const show = listener;
  if (!show) return Promise.resolve(false);
  return new Promise((resolve) => {
    show({
      reason,
      name,
      answer: (saveAs) => {
        show(null);
        resolve(saveAs);
      },
    });
  });
}
