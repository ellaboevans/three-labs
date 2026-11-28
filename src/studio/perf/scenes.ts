import type { Vector3 } from "three";
import { DEFAULT_LIGHTS, PRESETS } from "../lights";
import { SHOTS, VIEWS, type CamPose, type RoomView } from "../shots";
import type { AblationKey, StudioFixedState } from "./bridge";

/**
 * The three Phase 0 scenes (PRD-002 measurement plan). Development only.
 *
 * Each is a fixed scene state plus a fixed camera path. A path is a function of
 * k in 0..1; the harness plays it out and back once per run (k = 0 → 1 → 0), so
 * the camera ends where it began and every run sees the same views.
 */

export type PerfSceneKey = "walk" | "set" | "shoot";

export interface PerfScene {
  key: PerfSceneKey;
  label: string;
  state: StudioFixedState;
  /** Writes the camera position and look-at point for path position k. Must not allocate. */
  camera: (k: number, pos: Vector3, target: Vector3) => void;
  /** Ablations that would change nothing here because the effect is not active in this scene. */
  inactive: AblationKey[];
}

const view = (key: string): RoomView => VIEWS.find((v) => v.key === key)!;
const HERO: CamPose = SHOTS.find((s) => s.key === "hero")!.pose;

// The app's defaults on load: Rembrandt preset, props on, turntable still, 0 EV, High quality.
const base: Omit<StudioFixedState, "mode" | "view"> = {
  pose: HERO,
  lights: DEFAULT_LIGHTS,
  backdrop: PRESETS.rembrandt.backdrop,
  flags: PRESETS.rembrandt.flags,
  props: true,
  spin: false,
  ev: 0,
  quality: "high",
};

const WIDE = view("wide");
const SET = view("set");
/** Shoot sweeps this many degrees of azimuth from the hero shot, the same arc as the app's "Slow sweep". */
const SWEEP_DEG = -38;

export const PERF_SCENES: PerfScene[] = [
  {
    key: "walk",
    label: "Walk: Wide view, tracking 4.6 m along the front of the room",
    state: { ...base, mode: "studio", view: WIDE },
    camera: (k, pos, target) => {
      pos.set(WIDE.pos[0] + 4.6 * k, WIDE.pos[1], WIDE.pos[2]);
      target.set(WIDE.target[0], WIDE.target[1], WIDE.target[2]);
    },
    inactive: ["mirror", "dof"],
  },
  {
    key: "set",
    label: "Set: close view of the set, craning across it",
    state: { ...base, mode: "studio", view: SET },
    camera: (k, pos, target) => {
      pos.set(SET.pos[0] - 6.4 * k, SET.pos[1], SET.pos[2] + 0.8 * k);
      target.set(SET.target[0], SET.target[1], SET.target[2]);
    },
    inactive: ["mirror", "dof"],
  },
  {
    key: "shoot",
    label: "Shoot: Camera view, hero shot, all effects, 38° azimuth sweep",
    state: { ...base, mode: "camera", view: WIDE },
    camera: (k, pos, target) => {
      const a = ((HERO.az + SWEEP_DEG * k) * Math.PI) / 180;
      pos.set(Math.sin(a) * HERO.dist, HERO.h, Math.cos(a) * HERO.dist);
      target.set(0, HERO.ty, 0);
    },
    inactive: [],
  },
];

export const ABLATION_KEYS: AblationKey[] = [
  "transmission",
  "mirror",
  "dof",
  "bloom",
  "pointLights",
  "shadows",
  "envRebuild",
];

/**
 * The simulated light drag, for measuring reflection rebuilds: the key light circles
 * its default spot three times per run, changing every frame as a real drag does.
 */
export function dragKeyLight(u: number, out: { x: number; z: number }) {
  const [x, , z] = DEFAULT_LIGHTS.key.pos;
  const a = u * Math.PI * 6;
  out.x = x + 0.5 * Math.sin(a);
  out.z = z + 0.5 * (1 - Math.cos(a));
}
