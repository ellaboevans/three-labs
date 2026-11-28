/**
 * The two moods of the room (PRD-001 "Mood", ADR-002 "Moods"). Plain data, so it is unit-tested.
 *
 * A mood is picked once on entry and never changes during a session (RULES 9). Geometry, props and
 * the lightmap layout are shared; a mood is only: which baked lightmap is loaded, how its room
 * lights were mixed when it was baked, the windows, and the fill light for things that are not baked.
 */

export const MOODS = ["noir", "daylight"] as const;
export type Mood = (typeof MOODS)[number];

type RGB = [number, number, number];

/**
 * How one baked component is mixed into a mood's lightmap: a linear colour times a weight.
 * The components themselves are the same for both moods (they depend only on the room's shape):
 *
 * - `work`:    the five room work lights, as they were when they were live lights (weight 1 = that look);
 * - `windows`: skylight through the five windows in the left wall;
 * - `dome`:    even fill from above, shadowed by the props and the cyc: stands in for bounce light.
 *              Weight 1 puts an irradiance of 0.5 on open floor;
 * - `picture`: the slim picture light over each flag.
 */
export interface BakeMix {
  work: { color: RGB; k: number };
  windows: { color: RGB; k: number };
  dome: { color: RGB; k: number };
  picture: { color: RGB; k: number };
}
export const BAKE_COMPONENTS = ["work", "windows", "dome", "picture"] as const;
export type BakeComponent = (typeof BAKE_COMPONENTS)[number];

export interface MoodSpec {
  label: string;
  /** One line for the entry screen. */
  blurb: string;
  /** What the room is like, for the entry screen and screen readers. */
  detail: string;
  /** Behind everything (seen only from above the cut-away ceiling). */
  background: string;
  /** The window panes: a multiplier on the sky picture. Above 1 glows. */
  windowGlow: RGB;
  /** In the reflection map's stand-in scene: the windows and the room's walls, as glossy things see them. */
  windowReflect: RGB;
  shellReflect: RGB;
  /**
   * Fill light for everything that is not baked (products, props, stands, the camera): an image-based
   * light of three soft panels. `intensity` scales the lot; the rest are the panels' brightness:
   * overhead, the window side (left) and the far side (right).
   */
  fill: { intensity: number; top: number; windowSide: number; farSide: number };
  /** How the room's lights were mixed into this mood's lightmap. */
  bake: BakeMix;
}

/** Warm work-light white (#ffe4c4) and the picture lights' warm white, linear. */
const WORK: RGB = [1, 0.776, 0.552];
const PICTURE: RGB = [1, 0.9, 0.74];

export const MOOD_SPECS: Record<Mood, MoodSpec> = {
  noir: {
    label: "Noir",
    blurb: "Dark and controlled. Your lights do all the work.",
    detail: "Night outside the windows, dim warm work lights round the edges of the room, deep shadows on the set.",
    background: "#08080a",
    windowGlow: [0.07, 0.1, 0.19],
    windowReflect: [0.05, 0.07, 0.13],
    shellReflect: [0.05, 0.05, 0.052],
    fill: { intensity: 0.5, top: 2, windowSide: 0.8, farSide: 0.8 },
    bake: {
      work: { color: WORK, k: 1 },
      windows: { color: [0.55, 0.7, 1], k: 0 },
      dome: { color: [0.78, 0.82, 0.92], k: 2.0 },
      picture: { color: PICTURE, k: 1 },
    },
  },
  daylight: {
    label: "Daylight",
    blurb: "A bright commercial studio. Soft window light fills the room.",
    detail: "Daylight through the five tall windows, bright walls and floor, the work lights on low. High-key friendly.",
    background: "#15171a",
    windowGlow: [1.7, 1.8, 2.0],
    windowReflect: [1.5, 1.65, 1.9],
    shellReflect: [0.3, 0.31, 0.32],
    fill: { intensity: 1.0, top: 1.4, windowSide: 2.6, farSide: 0.7 },
    bake: {
      work: { color: [1, 0.9, 0.78], k: 0.35 },
      windows: { color: [0.86, 0.92, 1], k: 1.4 },
      dome: { color: [0.93, 0.95, 1], k: 4.0 },
      picture: { color: PICTURE, k: 0.6 },
    },
  },
};

export const isMood = (v: unknown): v is Mood => typeof v === "string" && (MOODS as readonly string[]).includes(v);
