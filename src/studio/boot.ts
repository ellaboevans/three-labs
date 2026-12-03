/**
 * Opening the studio: who may come in, and what the loading screen says (README 1a "Front door").
 *
 * Two things, both plain data so they can be tested without a browser:
 *
 * 1. The desktop check (RULES 1). The studio is for a mouse and keyboard, so a device whose main input is a
 *    finger (phones and tablets) is shown a "desktop only" screen and nothing of the studio is loaded.
 *    The question is asked of the input, not of the window's width or the browser's name: a narrow desktop
 *    window still comes in, and a phone asking for the "desktop site" still does not.
 *
 * 2. The loading screen's steps. They are the real stages of opening the studio, reported by the code that
 *    does each one (`StudioApp`, `StudioScene`): there is no timer and no made-up percentage (RULES 33).
 */
import { MOOD_SPECS, type Mood } from "./mood";

/** True where the main input is touch with no hover: phones and tablets. The same query is in `globals.css` (`touch-only`); a test checks they agree. */
export const TOUCH_ONLY_QUERY = "(hover: none) and (pointer: coarse)";

/**
 * Where opening has got to:
 *  - `code`: the studio's own code is being fetched;
 *  - `share`: a shared link is being read;
 *  - `entry`: the entry screen is up (choose a mood, or a room failed to load): the loading screen stands down;
 *  - `room`: the chosen mood's lightmap is being fetched;
 *  - `set`: the 3D scene is being built, up to its first drawn frame;
 *  - `ready`: the first frame is on screen.
 */
export type BootStage = "code" | "share" | "entry" | "room" | "set" | "ready";
export interface BootState {
  stage: BootStage;
  /** The session's mood, once known. */
  mood: Mood | null;
}
export interface BootReport {
  stage: BootStage;
  mood?: Mood;
}

export const BOOT_START: BootState = { stage: "code", mood: null };

/**
 * Takes a report. `ready` is final: once the studio has been drawn, nothing brings the loading screen back
 * (a hidden page's effects run again when it is shown, and would otherwise report an earlier stage).
 */
export function nextBoot(s: BootState, r: BootReport): BootState {
  if (s.stage === "ready") return s;
  const mood = r.mood ?? s.mood;
  return s.stage === r.stage && s.mood === mood ? s : { stage: r.stage, mood };
}

/** The loading screen covers the studio except on the entry screen and once the studio is drawn. */
export const loaderShown = (s: BootState) => s.stage !== "entry" && s.stage !== "ready";

export interface BootStep {
  key: "code" | "room" | "set";
  label: string;
  state: "done" | "now" | "next";
}

const AT: Record<BootStage, number> = { code: 0, share: 0, entry: 0, room: 1, set: 2, ready: 3 };

/** The three steps, in the order they happen, each done, under way or still to come. */
export function bootSteps(s: BootState): BootStep[] {
  const at = AT[s.stage];
  const labels: [BootStep["key"], string][] = [
    ["code", s.stage === "share" ? "Opening the shared setup" : "Opening the studio"],
    ["room", s.mood ? `Loading the ${MOOD_SPECS[s.mood].label} room` : "Loading the room"],
    ["set", "Building the set"],
  ];
  return labels.map(([key, label], i) => ({ key, label, state: i < at ? "done" : i === at ? "now" : "next" }));
}

/** One sentence for a screen reader: which step of how many, and what it is. */
export function bootSentence(s: BootState): string {
  const steps = bootSteps(s);
  const now = steps.findIndex((x) => x.state === "now");
  return now < 0 ? "The studio is ready." : `Setting up the studio. Step ${now + 1} of ${steps.length}: ${steps[now].label}.`;
}
