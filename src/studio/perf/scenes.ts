import type { Vector3 } from "three";
import { defaultDoc, type StudioDoc } from "../doc";
import { DEFAULT_LIGHTS } from "../lights";
import type { QualitySetting } from "../quality";
import { SHOTS, VIEWS, type CamPose, type RoomView } from "../shots";
import type { AblationKey } from "./bridge";

/**
 * The three Phase 0 scenes (PRD-002 measurement plan). Development only.
 *
 * Each is a fixed scene state plus a fixed camera path. A path is a function of
 * k in 0..1; the harness plays it out and back once per run (k = 0 → 1 → 0), so
 * the camera ends where it began and every run sees the same views.
 */

export type PerfSceneKey = "walk" | "set" | "shoot" | "lap" | "gallery";

export interface PerfScene {
  key: PerfSceneKey;
  label: string;
  /** The whole scene document for the run. Quality comes from the run's `tier` option. */
  state: StudioDoc;
  /**
   * Writes the camera position and look-at point for path position k. Must not allocate.
   * `pose` is the shooting camera's pose for the product in the run (Shoot sweeps around it).
   */
  camera: (k: number, pos: Vector3, target: Vector3, pose: CamPose) => void;
  /** Ablations that would change nothing here because the effect is not active in this scene. */
  inactive: AblationKey[];
  /**
   * The camera is not flown along a path: the first-person walker plays the scripted lap
   * (walk/lap.ts) over and over, physics and all, as a user walking would (Phase 5).
   */
  firstPerson?: boolean;
}

const view = (key: string): RoomView => VIEWS.find((v) => v.key === key)!;
const HERO: CamPose = SHOTS.find((s) => s.key === "hero")!.pose;

/**
 * The app's defaults on load: Rembrandt preset, props on, turntable still, 0 EV, hero pose.
 * Quality defaults to High, the tier that matches Phase 0's "High" setting, so runs compare.
 */
export const DEFAULT_RUN_TIER: QualitySetting = "high";
const doc = (mode: "studio" | "camera", view: RoomView): StudioDoc => {
  const d = defaultDoc();
  return { ...d, quality: DEFAULT_RUN_TIER, camera: { ...d.camera, mode, view: view.key, pose: { ...HERO }, shot: "hero" } };
};

const WIDE = view("wide");
const SET = view("set");
const GALLERY_VIEW = view("gallery");
/** Shoot sweeps this many degrees of azimuth from the hero shot, the same arc as the app's "Slow sweep". */
const SWEEP_DEG = -38;

export const PERF_SCENES: PerfScene[] = [
  {
    key: "walk",
    label: "Walk: Wide view, tracking 4.6 m along the front of the room",
    state: doc("studio", WIDE),
    camera: (k, pos, target) => {
      pos.set(WIDE.pos[0] + 4.6 * k, WIDE.pos[1], WIDE.pos[2]);
      target.set(WIDE.target[0], WIDE.target[1], WIDE.target[2]);
    },
    inactive: ["mirror", "dof"],
  },
  {
    key: "set",
    label: "Set: close view of the set, craning across it",
    state: doc("studio", SET),
    camera: (k, pos, target) => {
      pos.set(SET.pos[0] - 6.4 * k, SET.pos[1], SET.pos[2] + 0.8 * k);
      target.set(SET.target[0], SET.target[1], SET.target[2]);
    },
    inactive: ["mirror", "dof"],
  },
  {
    key: "shoot",
    label: "Shoot: Camera view, hero shot, all effects, 38° azimuth sweep",
    state: doc("camera", WIDE),
    camera: (k, pos, target, pose) => {
      const a = ((pose.az + SWEEP_DEG * k) * Math.PI) / 180;
      pos.set(Math.sin(a) * pose.dist, pose.h, Math.cos(a) * pose.dist);
      target.set(0, pose.ty, 0);
    },
    inactive: [],
  },
  {
    key: "lap",
    label: "Lap: first-person walk, the scripted lap of the room at eye height (physics on)",
    state: doc("studio", WIDE),
    camera: () => undefined,
    inactive: ["mirror", "dof"],
    firstPerson: true,
  },
  {
    // PRD-006: the one view the other scenes never see. They all look away from the front wall.
    key: "gallery",
    label: "Gallery: facing the framed photographs on the front wall, tracking 3 m along them",
    state: doc("studio", GALLERY_VIEW),
    camera: (k, pos, target) => {
      const dx = 1.5 - 3 * k;
      pos.set(GALLERY_VIEW.pos[0] + dx, GALLERY_VIEW.pos[1], GALLERY_VIEW.pos[2]);
      target.set(GALLERY_VIEW.target[0] + dx, GALLERY_VIEW.target[1], GALLERY_VIEW.target[2]);
    },
    inactive: ["mirror", "dof"],
  },
];

export const ABLATION_KEYS: AblationKey[] = [
  "transmission",
  "mirror",
  "dof",
  "bloom",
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
