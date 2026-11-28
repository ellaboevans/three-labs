/**
 * The scene document (ADR-004, SPEC §5): the one source of truth for a studio setup.
 *
 * Plain data and pure functions only, so all of it is unit-tested (doc.test.ts):
 * - `StudioDoc`, versioned and JSON-serialisable;
 * - `reduce`, the one reducer every change goes through, as a command;
 * - `History`, undo and redo over whole documents, with slider drags coalesced;
 * - `parseDoc`, strict validation of anything loaded (saved data is untrusted, RULES 28).
 *
 * Everything else (which light is selected, whether the panel is open, a drag in progress,
 * the camera's glide between shots) is UI state and lives outside the document.
 */
import { DEFAULT_LIGHTS, PRESETS, type BoxShape, type LightCfg, type LightId, type Vec3 } from "./lights";
import { QUALITY_SETTINGS, type QualitySetting } from "./quality";
import { DEFAULT_POSE, SHOTS, VIEWS, type CamPose } from "./shots";

export const DOC_VERSION = 1;
/** Saved documents larger than this are refused before parsing. A full document is about 1.2 KB. */
export const DOC_MAX_BYTES = 32 * 1024;

export type Mode = "studio" | "camera";
export const ASPECTS = { "1:1": 1, "4:5": 4 / 5, "3:2": 3 / 2, "16:9": 16 / 9 } as const;
export type Aspect = keyof typeof ASPECTS;
export const LIGHT_IDS: LightId[] = ["key", "fill", "rim"];
const SHAPES: BoxShape[] = ["rect", "strip", "octa"];

/** What a light's setup is. Its name and colour coding are fixed and not part of the document. */
export type DocLight = Pick<LightCfg, "pos" | "intensity" | "temp" | "size" | "shape" | "on">;

export interface StudioDoc {
  v: typeof DOC_VERSION;
  /** Picked once on entry (ADR-002). Only Noir exists so far. */
  mood: "noir";
  /** The Ghana flag is permanent studio identity (ADR-007); always visible in v1. */
  identity: { flag: { country: "GH"; visible: true } };
  backdrop: { color: string; kind: "cyc" };
  subject: { id: "bottle"; spin: boolean };
  lights: Record<LightId, DocLight>;
  /** The lighting preset the lights currently match, or null once anything is changed by hand. */
  preset: string | null;
  set: { props: boolean; cards: boolean };
  camera: {
    mode: Mode;
    /** Studio-view position: one of VIEWS. */
    view: string;
    /** The shooting camera. */
    pose: CamPose;
    /** The named shot the pose came from, or null when set by hand. */
    shot: string | null;
    aspect: Aspect;
    /** Exposure compensation in stops. */
    ev: number;
  };
  /** Quality tier, or Auto. A setting of this device more than of the scene, so undo leaves it alone. */
  quality: QualitySetting;
}

const docLight = (l: LightCfg): DocLight => ({ pos: [...l.pos] as Vec3, intensity: l.intensity, temp: l.temp, size: l.size, shape: l.shape, on: l.on });

export function defaultDoc(): StudioDoc {
  const p = PRESETS.rembrandt;
  return {
    v: DOC_VERSION,
    mood: "noir",
    identity: { flag: { country: "GH", visible: true } },
    backdrop: { color: p.backdrop, kind: "cyc" },
    subject: { id: "bottle", spin: false },
    lights: { key: docLight(DEFAULT_LIGHTS.key), fill: docLight(DEFAULT_LIGHTS.fill), rim: docLight(DEFAULT_LIGHTS.rim) },
    preset: "rembrandt",
    set: { props: true, cards: p.flags },
    camera: { mode: "studio", view: "wide", pose: { ...DEFAULT_POSE }, shot: "hero", aspect: "4:5", ev: 0 },
    quality: "auto",
  };
}

/** A light as the scene draws it: the document's setup plus the light's fixed name and colour. */
export function lightCfg(id: LightId, l: DocLight): LightCfg {
  const meta = DEFAULT_LIGHTS[id];
  return { id, label: meta.label, accent: meta.accent, ...l, pos: [...l.pos] as Vec3 };
}

/* ------------------------------------------------------------------ */
/* Ranges: the UI's own limits, so everything the UI can make is valid  */
/* ------------------------------------------------------------------ */

export const LIMITS = {
  light: {
    x: [-9.5, 9.5], y: [0.3, 3.6], z: [-2.6, 9],
    intensity: [0, 40], temp: [2500, 9000], size: [0.6, 3.2],
  },
  pose: { az: [-180, 180], h: [0.2, 4.4], dist: [0.4, 9], focal: [24, 135], aperture: [1.4, 16], ty: [0, 3] },
  ev: [-2, 2],
} as const;
const clamp = (v: number, [a, b]: readonly [number, number]) => Math.min(b, Math.max(a, v));

/* ------------------------------------------------------------------ */
/* Commands and the reducer                                            */
/* ------------------------------------------------------------------ */

export type Command =
  | { type: "applyPreset"; key: string }
  | { type: "setLight"; id: LightId; patch: Partial<Omit<DocLight, "pos">> & { y?: number } }
  | { type: "moveLight"; id: LightId; x: number; z: number }
  | { type: "setBackdrop"; color: string }
  | { type: "setSet"; patch: Partial<StudioDoc["set"]> }
  | { type: "setSpin"; spin: boolean }
  | { type: "setMode"; mode: Mode }
  | { type: "setView"; view: string }
  | { type: "goShot"; shot: string }
  | { type: "setPose"; patch: Partial<CamPose> }
  | { type: "setAspect"; aspect: Aspect }
  | { type: "setExposure"; ev: number }
  | { type: "setQuality"; quality: QualitySetting };

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Applies one command. Never throws and never produces an invalid document: values are clamped
 * to the UI's ranges and unknown keys (presets, views, shots) leave the document unchanged.
 */
export function reduce(doc: StudioDoc, cmd: Command): StudioDoc {
  switch (cmd.type) {
    case "applyPreset": {
      const p = PRESETS[cmd.key];
      if (!p) return doc;
      const lights = { ...doc.lights };
      for (const id of LIGHT_IDS) {
        const patch = p.lights[id];
        lights[id] = { ...lights[id], ...patch, pos: patch.pos ? ([...patch.pos] as Vec3) : lights[id].pos };
      }
      return { ...doc, lights, preset: cmd.key, backdrop: { ...doc.backdrop, color: p.backdrop }, set: { ...doc.set, cards: p.flags } };
    }
    case "setLight": {
      const cur = doc.lights[cmd.id];
      if (!cur) return doc;
      const { y, ...rest } = cmd.patch;
      const L = LIMITS.light;
      const next: DocLight = { ...cur };
      if (rest.intensity !== undefined) next.intensity = clamp(rest.intensity, L.intensity);
      if (rest.temp !== undefined) next.temp = clamp(rest.temp, L.temp);
      if (rest.size !== undefined) next.size = clamp(rest.size, L.size);
      if (rest.shape !== undefined && SHAPES.includes(rest.shape)) next.shape = rest.shape;
      if (rest.on !== undefined) next.on = !!rest.on;
      if (y !== undefined) next.pos = [cur.pos[0], clamp(y, L.y), cur.pos[2]];
      return { ...doc, lights: { ...doc.lights, [cmd.id]: next }, preset: null };
    }
    case "moveLight": {
      const cur = doc.lights[cmd.id];
      if (!cur || !Number.isFinite(cmd.x) || !Number.isFinite(cmd.z)) return doc;
      const pos: Vec3 = [clamp(cmd.x, LIMITS.light.x), cur.pos[1], clamp(cmd.z, LIMITS.light.z)];
      return { ...doc, lights: { ...doc.lights, [cmd.id]: { ...cur, pos } }, preset: null };
    }
    case "setBackdrop":
      return HEX.test(cmd.color) ? { ...doc, backdrop: { ...doc.backdrop, color: cmd.color } } : doc;
    case "setSet": {
      const set = { ...doc.set };
      if (cmd.patch.props !== undefined) set.props = !!cmd.patch.props;
      if (cmd.patch.cards !== undefined) set.cards = !!cmd.patch.cards;
      // Taking the black cards in or out changes the lighting look, so it is no longer the preset.
      return { ...doc, set, preset: cmd.patch.cards !== undefined && cmd.patch.cards !== doc.set.cards ? null : doc.preset };
    }
    case "setSpin":
      return { ...doc, subject: { ...doc.subject, spin: !!cmd.spin } };
    case "setMode":
      return cmd.mode === "studio" || cmd.mode === "camera" ? { ...doc, camera: { ...doc.camera, mode: cmd.mode } } : doc;
    case "setView":
      return VIEWS.some((v) => v.key === cmd.view) ? { ...doc, camera: { ...doc.camera, view: cmd.view } } : doc;
    case "goShot": {
      const s = SHOTS.find((x) => x.key === cmd.shot);
      return s ? { ...doc, camera: { ...doc.camera, pose: { ...s.pose }, shot: s.key } } : doc;
    }
    case "setPose": {
      const P = LIMITS.pose;
      const pose = { ...doc.camera.pose };
      for (const k of Object.keys(P) as (keyof CamPose)[]) {
        const v = cmd.patch[k];
        if (v !== undefined && Number.isFinite(v)) pose[k] = clamp(v, P[k]);
      }
      return { ...doc, camera: { ...doc.camera, pose, shot: null } };
    }
    case "setAspect":
      return cmd.aspect in ASPECTS ? { ...doc, camera: { ...doc.camera, aspect: cmd.aspect } } : doc;
    case "setExposure":
      return Number.isFinite(cmd.ev) ? { ...doc, camera: { ...doc.camera, ev: clamp(cmd.ev, LIMITS.ev) } } : doc;
    case "setQuality":
      return QUALITY_SETTINGS.includes(cmd.quality) ? { ...doc, quality: cmd.quality } : doc;
  }
}

/**
 * Commands that come in streams (a slider being dragged) share a key; consecutive commands with
 * the same key inside the window become one undo step.
 */
export function coalesceKey(cmd: Command): string | null {
  switch (cmd.type) {
    case "setLight":
      return `light:${cmd.id}:${Object.keys(cmd.patch).sort().join(",")}`;
    case "setPose":
      return `pose:${Object.keys(cmd.patch).sort().join(",")}`;
    case "setExposure":
      return "ev";
    default:
      return null;
  }
}

export const sameDoc = (a: StudioDoc, b: StudioDoc) => JSON.stringify(a) === JSON.stringify(b);

/* ------------------------------------------------------------------ */
/* Undo and redo                                                       */
/* ------------------------------------------------------------------ */

export interface History {
  past: StudioDoc[];
  present: StudioDoc;
  future: StudioDoc[];
  /** for coalescing */
  lastKey: string | null;
  lastAt: number;
}

export const HISTORY_LIMIT = 100;
export const COALESCE_MS = 1000;

export const startHistory = (doc: StudioDoc): History => ({ past: [], present: doc, future: [], lastKey: null, lastAt: -Infinity });

/** Settings that belong to the device rather than the scene; undo and redo keep their current value. */
const keepDeviceSettings = (restored: StudioDoc, current: StudioDoc): StudioDoc =>
  restored.quality === current.quality ? restored : { ...restored, quality: current.quality };

export function apply(h: History, cmd: Command, now: number): History {
  const next = reduce(h.present, cmd);
  if (next === h.present || sameDoc(next, h.present)) return h;
  if (cmd.type === "setQuality") return { ...h, present: next }; // not an undo step
  const key = coalesceKey(cmd);
  if (key !== null && key === h.lastKey && now - h.lastAt < COALESCE_MS && h.past.length > 0) {
    return { ...h, present: next, future: [], lastAt: now };
  }
  const past = [...h.past, h.present];
  if (past.length > HISTORY_LIMIT) past.shift();
  return { past, present: next, future: [], lastKey: key, lastAt: now };
}

export function undo(h: History): History {
  if (h.past.length === 0) return h;
  const prev = keepDeviceSettings(h.past[h.past.length - 1], h.present);
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future], lastKey: null, lastAt: -Infinity };
}

export function redo(h: History): History {
  if (h.future.length === 0) return h;
  const next = keepDeviceSettings(h.future[0], h.present);
  return { past: [...h.past, h.present], present: next, future: h.future.slice(1), lastKey: null, lastAt: -Infinity };
}

/* ------------------------------------------------------------------ */
/* Validation of saved or shared documents                             */
/* ------------------------------------------------------------------ */

export type ParseResult = { ok: true; doc: StudioDoc } | { ok: false; error: string };

class Invalid extends Error {}
const fail = (msg: string): never => {
  throw new Invalid(msg);
};
const obj = (v: unknown, at: string): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(`${at} is not an object`);
const num = (v: unknown, at: string, [a, b]: readonly [number, number]): number =>
  typeof v === "number" && Number.isFinite(v) && v >= a && v <= b ? v : fail(`${at} must be a number from ${a} to ${b}`);
const bool = (v: unknown, at: string): boolean => (typeof v === "boolean" ? v : fail(`${at} must be true or false`));
const oneOf = <T extends string>(v: unknown, at: string, options: readonly T[]): T =>
  typeof v === "string" && (options as readonly string[]).includes(v) ? (v as T) : fail(`${at} must be one of ${options.join(", ")}`);
const nullableOneOf = <T extends string>(v: unknown, at: string, options: readonly T[]): T | null => (v === null ? null : oneOf(v, at, options));

/**
 * Checks a parsed JSON value and builds a clean document from it. Unknown extra fields are
 * dropped; anything missing, of the wrong type or out of range is an error naming the field.
 */
export function validateDoc(raw: unknown): ParseResult {
  try {
    const d = obj(raw, "the setup");
    if (d.v !== DOC_VERSION) fail(`version ${JSON.stringify(d.v)} is not supported (expected ${DOC_VERSION})`);
    oneOf(d.mood, "mood", ["noir"] as const);
    const flag = obj(obj(d.identity, "identity").flag, "identity.flag");
    if (flag.country !== "GH" || flag.visible !== true) fail("identity.flag must be the Ghana flag, visible");
    const bd = obj(d.backdrop, "backdrop");
    const color = typeof bd.color === "string" && HEX.test(bd.color) ? bd.color : fail("backdrop.color must be a colour like #3a3a40");
    oneOf(bd.kind, "backdrop.kind", ["cyc"] as const);
    const sub = obj(d.subject, "subject");
    oneOf(sub.id, "subject.id", ["bottle"] as const);
    const spin = bool(sub.spin, "subject.spin");

    const ls = obj(d.lights, "lights");
    const L = LIMITS.light;
    const lights = {} as Record<LightId, DocLight>;
    for (const id of LIGHT_IDS) {
      const l = obj(ls[id], `lights.${id}`);
      const p = Array.isArray(l.pos) && l.pos.length === 3 ? l.pos : fail(`lights.${id}.pos must be [x, y, z]`);
      lights[id] = {
        pos: [num(p[0], `lights.${id}.pos x`, L.x), num(p[1], `lights.${id}.pos y`, L.y), num(p[2], `lights.${id}.pos z`, L.z)],
        intensity: num(l.intensity, `lights.${id}.intensity`, L.intensity),
        temp: num(l.temp, `lights.${id}.temp`, L.temp),
        size: num(l.size, `lights.${id}.size`, L.size),
        shape: oneOf(l.shape, `lights.${id}.shape`, SHAPES),
        on: bool(l.on, `lights.${id}.on`),
      };
    }
    const preset = nullableOneOf(d.preset, "preset", Object.keys(PRESETS));
    const set = obj(d.set, "set");
    const cam = obj(d.camera, "camera");
    const pose = obj(cam.pose, "camera.pose");
    const P = LIMITS.pose;
    const doc: StudioDoc = {
      v: DOC_VERSION,
      mood: "noir",
      identity: { flag: { country: "GH", visible: true } },
      backdrop: { color, kind: "cyc" },
      subject: { id: "bottle", spin },
      lights,
      preset,
      set: { props: bool(set.props, "set.props"), cards: bool(set.cards, "set.cards") },
      camera: {
        mode: oneOf(cam.mode, "camera.mode", ["studio", "camera"] as const),
        view: oneOf(cam.view, "camera.view", VIEWS.map((v) => v.key)),
        pose: {
          az: num(pose.az, "camera.pose.az", P.az),
          h: num(pose.h, "camera.pose.h", P.h),
          dist: num(pose.dist, "camera.pose.dist", P.dist),
          focal: num(pose.focal, "camera.pose.focal", P.focal),
          aperture: num(pose.aperture, "camera.pose.aperture", P.aperture),
          ty: num(pose.ty, "camera.pose.ty", P.ty),
        },
        shot: nullableOneOf(cam.shot, "camera.shot", SHOTS.map((s) => s.key)),
        aspect: oneOf(cam.aspect, "camera.aspect", Object.keys(ASPECTS) as Aspect[]),
        ev: num(cam.ev, "camera.ev", LIMITS.ev),
      },
      quality: oneOf(d.quality, "quality", QUALITY_SETTINGS),
    };
    return { ok: true, doc };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    return { ok: false, error: "the setup could not be read" };
  }
}

/** From stored text. Never throws. */
export function parseDoc(text: string): ParseResult {
  if (typeof text !== "string") return { ok: false, error: "the setup is not text" };
  if (text.length > DOC_MAX_BYTES) return { ok: false, error: `the setup is ${Math.round(text.length / 1024)} KB, over the ${DOC_MAX_BYTES / 1024} KB limit` };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "the setup is not valid JSON" };
  }
  return validateDoc(raw);
}
