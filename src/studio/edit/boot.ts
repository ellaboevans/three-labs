/**
 * Opening the video editor: what its loading screen says (ADR-015 "The editor's loading screen").
 *
 * The same screen as the studio's (`components/LoadingScreen.tsx`, `studio/boot.ts`), with the editor's own
 * three steps. They are the real stages of opening it, reported by the code that does each one
 * (`EditorClient`, `EditorPage`): there is no timer and no made-up percentage (RULES 33).
 *
 * Plain data, so it can be tested without a browser. It is loaded with the editor's page, before the
 * editor's code, so it imports nothing.
 */

/**
 * Where opening has got to:
 *  - `code`: the editor's own code is being fetched;
 *  - `project`: the clips kept in this browser are being opened, and the project kept with them;
 *  - `recording`: a recording handed over by the studio is being checked and added;
 *  - `type`: the titles' fonts are being loaded and a sound format chosen;
 *  - `ready`: the editor is there.
 */
export type EditorBootStage = "code" | "project" | "recording" | "type" | "ready";

export const EDITOR_BOOT_START: EditorBootStage = "code";

/**
 * Takes a report. `ready` is final: once the editor has opened, nothing brings the loading screen back
 * (the page's effects run again each time it is shown, and report the earlier stages again).
 */
export const nextEditorBoot = (s: EditorBootStage, r: EditorBootStage): EditorBootStage => (s === "ready" ? s : r);

/** The loading screen covers the editor until it is ready. */
export const editorLoaderShown = (s: EditorBootStage) => s !== "ready";

export interface EditorBootStep {
  key: "code" | "project" | "type";
  label: string;
  state: "done" | "now" | "next";
}

const AT: Record<EditorBootStage, number> = { code: 0, project: 1, recording: 1, type: 2, ready: 3 };

/** The three steps, in the order they happen, each done, under way or still to come. */
export function editorBootSteps(s: EditorBootStage): EditorBootStep[] {
  const at = AT[s];
  const labels: [EditorBootStep["key"], string][] = [
    ["code", "Opening the editor"],
    ["project", s === "recording" ? "Adding your recording" : "Opening your project"],
    ["type", "Loading titles and sound"],
  ];
  return labels.map(([key, label], i) => ({ key, label, state: i < at ? "done" : i === at ? "now" : "next" }));
}

/** One sentence for a screen reader: which step of how many, and what it is. */
export function editorBootSentence(s: EditorBootStage): string {
  const steps = editorBootSteps(s);
  const now = steps.findIndex((x) => x.state === "now");
  return now < 0 ? "The editor is ready." : `Setting up the editor. Step ${now + 1} of ${steps.length}: ${steps[now].label}.`;
}
