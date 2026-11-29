/**
 * The tutorial's steps (PRD-003 R8): each is recognised from what the player does, so nothing
 * has to be clicked in order and nothing is locked while a step is open. Plain logic, unit-tested.
 *
 * A step is done once and stays done. The tutorial is finished when every step is.
 */
import type { Command, StudioDoc } from "../doc";
import type { StepEvent } from "./briefs";

export interface TutorialState {
  done: StepEvent[];
  /** What the setup was when the tutorial started, so "another" preset or shot means another. */
  base: { preset: string | null; shot: string | null };
}

export function startTutorial(doc: StudioDoc): TutorialState {
  return { done: doc.camera.mode === "camera" ? ["camera-view"] : [], base: { preset: doc.preset, shot: doc.camera.shot } };
}

/** What just happened: a command the store applied, or a capture. */
export type TutorialEvent = { cmd: Command | null; doc: StudioDoc } | { captured: true; doc: StudioDoc };

/** The steps that the event completes, added to those already done (in step order). */
export function advance(state: TutorialState, e: TutorialEvent, order: readonly StepEvent[]): TutorialState {
  const done = new Set(state.done);
  const d = e.doc;
  if ("captured" in e) done.add("captured");
  else {
    if (d.preset !== null && d.preset !== state.base.preset) done.add("preset-changed");
    if (e.cmd?.type === "moveLight") done.add("light-moved");
    if (d.camera.shot !== null && d.camera.shot !== state.base.shot) done.add("shot-changed");
  }
  if (d.camera.mode === "camera") done.add("camera-view");
  const next = order.filter((s) => done.has(s));
  return next.length === state.done.length ? state : { ...state, done: next };
}

export const finished = (state: TutorialState, order: readonly StepEvent[]) => order.every((s) => state.done.includes(s));
