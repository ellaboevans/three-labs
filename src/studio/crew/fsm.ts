/**
 * The photographer's animation state machine (PRD-004 R2; ADR-005 §3, "Phase 7 as built").
 * Hand-written, no animation runtime: six states, the transitions allowed between them, and a timed
 * crossfade on every change.
 *
 * Each state is a "clip" for the upper body, described by four layer weights the body blends:
 * - `swing`: how much the arms swing with the stride;
 * - `grip`:  how far the gripping hand has gone to the light stand (two-bone IK, ADR-005 §5);
 * - `look`:  how much the head turns to its target;
 * - `lean`:  forward lean of the trunk, radians.
 * The legs are not a clip: the footstep planner (body.ts) places the feet in every state, so a
 * crossfade can never make a planted foot slide.
 *
 * Plain logic, no time of its own: the caller advances it with a fixed step (director.ts), so the
 * same sequence of commands gives the same weights every time (RULES 29).
 */

export type StateName = "idle" | "turn" | "walk" | "reach" | "carry" | "release";

export interface Layers {
  swing: number;
  grip: number;
  look: number;
  lean: number;
}

interface StateDef {
  layers: Layers;
  /** Crossfade into this state, seconds. */
  fade: number;
  /** States it may go to next. */
  next: readonly StateName[];
}

export const STATES: Record<StateName, StateDef> = {
  idle: { layers: { swing: 0, grip: 0, look: 0.7, lean: 0 }, fade: 0.35, next: ["turn", "walk", "reach"] },
  turn: { layers: { swing: 0.15, grip: 0, look: 0.85, lean: 0.02 }, fade: 0.2, next: ["idle", "walk", "reach"] },
  walk: { layers: { swing: 1, grip: 0, look: 0.6, lean: 0.05 }, fade: 0.25, next: ["idle", "turn", "reach"] },
  // reaching for the stand is the crossfade itself: the hand arrives as the fade completes
  reach: { layers: { swing: 0, grip: 1, look: 1, lean: 0.07 }, fade: 0.45, next: ["carry", "release"] },
  carry: { layers: { swing: 0.35, grip: 1, look: 0.7, lean: 0.06 }, fade: 0.3, next: ["release"] },
  release: { layers: { swing: 0, grip: 0, look: 0.5, lean: 0.02 }, fade: 0.4, next: ["idle", "turn", "walk"] },
};

const KEYS = ["swing", "grip", "look", "lean"] as const;
const smooth = (t: number) => t * t * (3 - 2 * t);

export class Fsm {
  state: StateName = "idle";
  /** Seconds in the current state. */
  t = 0;
  private from: Layers = { ...STATES.idle.layers };
  private out: Layers = { ...STATES.idle.layers };

  /** Go to `next` if the table allows it (or it is the current state). Returns whether it did. */
  go(next: StateName): boolean {
    if (next === this.state) return true;
    if (!STATES[this.state].next.includes(next)) return false;
    this.from = { ...this.layers() }; // fade from wherever the blend is now: no jump
    this.state = next;
    this.t = 0;
    return true;
  }

  /** Jump straight to a state with no fade, whatever the table says (Skip, a teleport). */
  snap(next: StateName) {
    this.state = next;
    this.t = STATES[next].fade;
    this.from = { ...STATES[next].layers };
  }

  update(dt: number) {
    this.t += dt;
  }

  /** How far the crossfade into the current state has gone, 0 to 1. */
  get progress(): number {
    const f = STATES[this.state].fade;
    return f <= 0 ? 1 : Math.min(1, this.t / f);
  }

  get settled(): boolean {
    return this.progress >= 1;
  }

  /** The blended layer weights now. The returned object is reused: copy it to keep it. */
  layers(): Layers {
    const to = STATES[this.state].layers;
    const w = smooth(this.progress);
    for (const k of KEYS) this.out[k] = this.from[k] + (to[k] - this.from[k]) * w;
    return this.out;
  }
}
