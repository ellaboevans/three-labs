/**
 * What the path-traced Render draws, worked out from the scene document alone (PHASES "Phase 8b",
 * ADR-011). Plain data: the camera, each softbox as an area light, and the list of things on the
 * set. `tracedSet.ts` builds exactly this and nothing else, and it is given no live scene to copy
 * from, so the room, the flags and the photographer cannot get into a Render.
 *
 * Unit-tested (render.test.ts): every light that is on and the camera carry over from the document.
 */
import { ASPECTS, LIGHT_IDS, lightCfg, type StudioDoc } from "../doc";
import { kelvinToColor, panelDims, SUBJECT_Y, type BoxShape, type LightId, type Vec3 } from "../lights";
import { TRACED_BOUNCES } from "../materials";
import { MOOD_SPECS, type Mood } from "../mood";
import { frameOf, productOf, SET_SCALE, type SubjectState } from "../products/catalog";
import { focusDistance, poseToPos } from "../shots";
import { clampTarget, RENDER_LONG_SIDE, RENDER_SAMPLES } from "./rules";

/** The viewfinder shows this share of the live camera's height (StudioScene), unless the window is too narrow for it. */
export const VIEWFINDER_SHARE = 0.78;
/** The softbox's diffuser sits this far in front of the light's position, toward the subject. */
const DIFFUSER_OFFSET = 0.06;

export interface PlanLight {
  id: LightId;
  shape: BoxShape;
  /** An octabox emits from a disc; the others from a rectangle. */
  circular: boolean;
  /** The emitting panel, metres. For a disc both are its diameter. */
  width: number;
  height: number;
  /** Centre of the panel, and the point it faces. */
  position: Vec3;
  target: Vec3;
  kelvin: number;
  /** Linear RGB of that colour temperature. */
  color: Vec3;
  intensity: number;
}

export interface PlanCamera {
  position: Vec3;
  target: Vec3;
  /** Vertical field of view of the picture (the viewfinder's part of the live camera's view), degrees. */
  fovDeg: number;
  aspect: number;
  focalMm: number;
  fStop: number;
  /** Distance to the plane of focus, set units. */
  focusDistance: number;
  /**
   * The lens opening, millimetres, at the set's scale: the set is drawn `SET_SCALE` times life
   * size, so the opening is scaled with it and the blur is what the real lens gives on the real product.
   */
  apertureMm: number;
}

/** The things on the set, by what they are. There is no entry for the room, a flag or the photographer. */
export type PlanObject =
  | { role: "product"; subject: SubjectState }
  | { role: "turntable" }
  | { role: "backdrop"; color: string }
  | { role: "prop"; which: "ball" | "cube" | "drum" }
  | { role: "card"; side: -1 | 1 };
export const PLAN_ROLES = ["product", "turntable", "backdrop", "prop", "card"] as const;

export interface RenderPlan {
  width: number;
  height: number;
  camera: PlanCamera;
  /** One per softbox that is switched on with some power. */
  lights: PlanLight[];
  objects: PlanObject[];
  /** The mood's fill light for things that are not baked: three soft panels (overhead, window side, far side). */
  fill: { intensity: number; top: number; windowSide: number; farSide: number };
  /** What is behind everything: the mood's background colour (there is no room in a Render). */
  background: string;
  /** Tone-mapping exposure, 2^EV, as the live view. */
  exposure: number;
  bounces: number;
  samples: { target: number; cap: number };
}

export interface PlanOptions {
  /** The viewfinder's share of the live camera's height in this window, so the framing matches what is on screen. */
  frameShare?: number;
  /** Samples to aim for (clamped to the cap). The standard still when omitted. */
  target?: number;
  /** The picture's longer side, pixels. */
  longSide?: number;
}

export function renderPlan(doc: StudioDoc, mood: Mood, o: PlanOptions = {}): RenderPlan {
  const ratio = ASPECTS[doc.camera.aspect];
  const long = Math.round(o.longSide ?? RENDER_LONG_SIDE);
  const width = ratio >= 1 ? long : Math.round(long * ratio);
  const height = ratio >= 1 ? Math.round(long / ratio) : long;

  /* the camera: the shot's pose and lens */
  const pose = doc.camera.pose;
  const liveFov = 2 * Math.atan(12 / pose.focal); // 24 mm sensor height
  const fov = 2 * Math.atan((o.frameShare ?? VIEWFINDER_SHARE) * Math.tan(liveFov / 2));
  const subject = doc.subject;
  const camera: PlanCamera = {
    position: poseToPos(pose),
    target: [0, pose.ty, 0],
    fovDeg: (fov * 180) / Math.PI,
    aspect: ratio,
    focalMm: pose.focal,
    fStop: pose.aperture,
    focusDistance: focusDistance(pose, frameOf(productOf(subject)).focus),
    apertureMm: (SET_SCALE * pose.focal) / pose.aperture,
  };

  /* the softboxes: real area lights, each facing the subject */
  const lights: PlanLight[] = [];
  for (const id of LIGHT_IDS) {
    const cfg = lightCfg(id, doc.lights[id]);
    if (!cfg.on || cfg.intensity <= 0) continue;
    const [w, h] = panelDims(cfg.shape, cfg.size);
    const [x, y, z] = cfg.pos;
    const n = Math.hypot(x, y - SUBJECT_Y, z) || 1;
    const c = kelvinToColor(cfg.temp);
    lights.push({
      id,
      shape: cfg.shape,
      circular: cfg.shape === "octa",
      width: w,
      height: cfg.shape === "octa" ? w : h,
      position: [x - (x / n) * DIFFUSER_OFFSET, y - ((y - SUBJECT_Y) / n) * DIFFUSER_OFFSET, z - (z / n) * DIFFUSER_OFFSET],
      target: [0, SUBJECT_Y, 0],
      kelvin: cfg.temp,
      color: [c.r, c.g, c.b],
      intensity: cfg.intensity,
    });
  }

  /* the set */
  const objects: PlanObject[] = [{ role: "product", subject }, { role: "turntable" }, { role: "backdrop", color: doc.backdrop.color }];
  if (doc.set.props) for (const which of ["ball", "cube", "drum"] as const) objects.push({ role: "prop", which });
  if (doc.set.cards) for (const side of [-1, 1] as const) objects.push({ role: "card", side });

  const spec = MOOD_SPECS[mood];
  return {
    width,
    height,
    camera,
    lights,
    objects,
    fill: { ...spec.fill },
    background: spec.background,
    exposure: 2 ** doc.camera.ev,
    bounces: subject.id === "ring" ? TRACED_BOUNCES.gem : TRACED_BOUNCES.standard,
    samples: { target: clampTarget(o.target), cap: RENDER_SAMPLES.cap },
  };
}
