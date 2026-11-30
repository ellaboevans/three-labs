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
import { MOODS, type Mood } from "./mood";
import { QUALITY_SETTINGS, type QualitySetting } from "./quality";
import { DEFAULT_POSE, SHOTS, VIEWS, type CamPose } from "./shots";
import {
  DEFAULT_BOTTLE,
  DEFAULT_RING,
  DEFAULT_WATCH,
  frameOf,
  GEMS,
  importMaxHeightCm,
  PICTURE_MATERIALS,
  pictureAspect,
  POSE_LIMITS,
  PRODUCT_IDS,
  PRODUCT_LIMITS,
  productOf,
  RING_METALS,
  shotPose,
  WATCH_METALS,
  type BottleParams,
  type ImportRef,
  type PictureRef,
  type ProductId,
  type RingParams,
  type SubjectState,
  type WatchParams,
} from "./products/catalog";

/**
 * Version 2 (Phase 2) added the product on the turntable; version 3 (Phase 3) the product made from
 * a picture; version 4 (Phase 4) the Daylight mood. Older documents are upgraded on load, and count
 * as not having chosen a mood yet (they predate the choice).
 */
export const DOC_VERSION = 4;
/** Saved documents larger than this are refused before parsing. A full document is about 1.5 KB. */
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
  /**
   * Which room the setup is in (ADR-002). Picked once on the entry screen and fixed for the session
   * (RULES 9): only `setMood`, sent from the entry screen, changes it; undo and redo leave it alone.
   */
  mood: Mood;
  /** The Ghana flag is permanent studio identity (ADR-007); always visible in v1. */
  identity: { flag: { country: "GH"; visible: true } };
  backdrop: { color: string; kind: "cyc" };
  /** The product on the turntable (SPEC §8): which one, each preset's parameters, and the turntable's spin. */
  subject: SubjectState & { spin: boolean };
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

export const defaultSubject = (): StudioDoc["subject"] => ({
  id: "bottle",
  spin: false,
  bottle: { ...DEFAULT_BOTTLE },
  watch: { ...DEFAULT_WATCH },
  ring: { ...DEFAULT_RING },
  import: null,
  picture: null,
});

export function defaultDoc(): StudioDoc {
  const p = PRESETS.rembrandt;
  return {
    v: DOC_VERSION,
    mood: "noir",
    identity: { flag: { country: "GH", visible: true } },
    backdrop: { color: p.backdrop, kind: "cyc" },
    subject: defaultSubject(),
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
  // dist reaches 0.1 since Phase 2: small products are shot from close, and the overhead sits right above them
  pose: POSE_LIMITS,
  bottle: PRODUCT_LIMITS.bottle,
  import: PRODUCT_LIMITS.import,
  picture: PRODUCT_LIMITS.picture,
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
  | { type: "setProduct"; id: ProductId }
  | { type: "setBottle"; patch: Partial<BottleParams> }
  | { type: "setWatch"; patch: Partial<WatchParams> }
  | { type: "setRing"; patch: Partial<RingParams> }
  /** Put a validated, stored import on the turntable. */
  | { type: "setImport"; ref: ImportRef }
  | { type: "setImportHeight"; heightCm: number }
  /** Put a stored picture product on the turntable. */
  | { type: "setPicture"; ref: PictureRef }
  | { type: "setPictureOptions"; patch: Partial<Pick<PictureRef, "rung" | "heightCm" | "material" | "thicknessMm" | "wrap" | "reliefDepth">> }
  | { type: "setMode"; mode: Mode }
  | { type: "setView"; view: string }
  | { type: "goShot"; shot: string }
  | { type: "setPose"; patch: Partial<CamPose> }
  | { type: "setAspect"; aspect: Aspect }
  | { type: "setExposure"; ev: number }
  | { type: "setQuality"; quality: QualitySetting }
  /** From the entry screen only, before the room is loaded. Never sent while a room is showing. */
  | { type: "setMood"; mood: Mood };

const HEX = /^#[0-9a-fA-F]{6}$/;
const IMPORT_KEY = /^[0-9a-f]{16}$/;

/** A clean import reference, or null if any part of it is unusable. */
function cleanImport(r: ImportRef | null | undefined): ImportRef | null {
  if (!r || typeof r.key !== "string" || !IMPORT_KEY.test(r.key) || typeof r.name !== "string") return null;
  if (!Number.isFinite(r.heightCm) || !Number.isFinite(r.aspect)) return null;
  const aspect = clamp(r.aspect, LIMITS.import.aspect);
  const name = r.name.slice(0, LIMITS.import.nameLength) || "Imported model";
  return { key: r.key, name, aspect, heightCm: clamp(r.heightCm, [LIMITS.import.heightCm[0], importMaxHeightCm(aspect)]) };
}

const RUNGS = ["card", "revolve", "relief"] as const;
const SUGGESTED = ["card", "revolve"] as const;
const RELIEF_DEFAULT = 0.35;

/** A clean picture reference, or null if any part of it is unusable. */
function cleanPicture(r: PictureRef | null | undefined): PictureRef | null {
  if (!r || typeof r.key !== "string" || !IMPORT_KEY.test(r.key) || typeof r.name !== "string") return null;
  if (!RUNGS.includes(r.rung) || !SUGGESTED.includes(r.suggested) || !PICTURE_MATERIALS.includes(r.material)) return null;
  if (![r.heightCm, r.aspect, r.cardAspect, r.thicknessMm].every(Number.isFinite)) return null;
  if (r.reliefDepth !== undefined && !Number.isFinite(r.reliefDepth)) return null; // absent means the default; a bad number is refused
  const P = LIMITS.picture;
  const aspect = clamp(r.aspect, P.aspect);
  const cardAspect = clamp(r.cardAspect, P.aspect);
  return {
    key: r.key,
    name: r.name.slice(0, P.nameLength) || "My product",
    rung: r.rung,
    suggested: r.suggested,
    heightCm: clamp(r.heightCm, [P.heightCm[0], importMaxHeightCm(pictureAspect({ rung: r.rung, aspect, cardAspect }))]),
    aspect,
    cardAspect,
    material: r.material,
    thicknessMm: clamp(r.thicknessMm, P.thicknessMm),
    wrap: !!r.wrap,
    reliefDepth: r.reliefDepth === undefined ? RELIEF_DEFAULT : clamp(r.reliefDepth, P.reliefDepth),
  };
}

/** The camera pose for a named shot of the product now on the turntable. */
const poseFor = (subject: SubjectState, shotKey: string): CamPose | null => {
  const s = SHOTS.find((x) => x.key === shotKey);
  return s ? shotPose(s, frameOf(productOf(subject))) : null;
};

/**
 * After the product or its size changes, the camera follows: a named shot is re-composed for the
 * new product. A hand-set pose is kept when only a size changed, and replaced by the hero shot
 * when the product itself changed (a pose made for a bottle means nothing for a ring).
 */
function reframe(doc: StudioDoc, subject: StudioDoc["subject"], productChanged: boolean): StudioDoc {
  const shot = doc.camera.shot ?? (productChanged ? "hero" : null);
  const pose = shot ? poseFor(subject, shot) : null;
  return { ...doc, subject, camera: pose && shot ? { ...doc.camera, pose, shot } : doc.camera };
}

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
    case "setProduct": {
      if (!PRODUCT_IDS.includes(cmd.id) || cmd.id === doc.subject.id) return doc;
      if (cmd.id === "import" && !doc.subject.import) return doc; // nothing imported yet
      if (cmd.id === "picture" && !doc.subject.picture) return doc; // no picture product yet
      return reframe(doc, { ...doc.subject, id: cmd.id }, true);
    }
    case "setBottle": {
      const b = { ...doc.subject.bottle };
      const p = cmd.patch;
      if (p.heightCm !== undefined && Number.isFinite(p.heightCm)) b.heightCm = clamp(p.heightCm, LIMITS.bottle.heightCm);
      if (p.shoulder !== undefined && Number.isFinite(p.shoulder)) b.shoulder = clamp(p.shoulder, LIMITS.bottle.shoulder);
      if (p.tint !== undefined && HEX.test(p.tint)) b.tint = p.tint;
      if (p.liquid !== undefined && HEX.test(p.liquid)) b.liquid = p.liquid;
      return reframe(doc, { ...doc.subject, bottle: b }, false);
    }
    case "setWatch": {
      const w = { ...doc.subject.watch };
      const p = cmd.patch;
      if (p.metal !== undefined && WATCH_METALS.includes(p.metal)) w.metal = p.metal;
      if (p.dial !== undefined && HEX.test(p.dial)) w.dial = p.dial;
      if (p.strap !== undefined && HEX.test(p.strap)) w.strap = p.strap;
      return { ...doc, subject: { ...doc.subject, watch: w } };
    }
    case "setRing": {
      const r = { ...doc.subject.ring };
      const p = cmd.patch;
      if (p.metal !== undefined && RING_METALS.includes(p.metal)) r.metal = p.metal;
      if (p.gem !== undefined && GEMS.includes(p.gem)) r.gem = p.gem;
      return { ...doc, subject: { ...doc.subject, ring: r } };
    }
    case "setImport": {
      const ref = cleanImport(cmd.ref);
      return ref ? reframe(doc, { ...doc.subject, id: "import", import: ref }, true) : doc;
    }
    case "setImportHeight": {
      const im = doc.subject.import;
      if (!im || !Number.isFinite(cmd.heightCm)) return doc;
      const heightCm = clamp(cmd.heightCm, [LIMITS.import.heightCm[0], importMaxHeightCm(im.aspect)]);
      return reframe(doc, { ...doc.subject, import: { ...im, heightCm } }, false);
    }
    case "setPicture": {
      const ref = cleanPicture(cmd.ref);
      return ref ? reframe(doc, { ...doc.subject, id: "picture", picture: ref }, true) : doc;
    }
    case "setPictureOptions": {
      const cur = doc.subject.picture;
      if (!cur) return doc;
      const p = cmd.patch;
      const next = cleanPicture({
        ...cur,
        ...(p.rung !== undefined ? { rung: p.rung } : {}),
        ...(p.heightCm !== undefined ? { heightCm: p.heightCm } : {}),
        ...(p.material !== undefined ? { material: p.material } : {}),
        ...(p.thicknessMm !== undefined ? { thicknessMm: p.thicknessMm } : {}),
        ...(p.wrap !== undefined ? { wrap: p.wrap } : {}),
        ...(p.reliefDepth !== undefined ? { reliefDepth: p.reliefDepth } : {}),
      });
      if (!next) return doc;
      // a new rung or size changes how it is framed
      return reframe(doc, { ...doc.subject, picture: next }, false);
    }
    case "setMode":
      return cmd.mode === "studio" || cmd.mode === "camera" ? { ...doc, camera: { ...doc.camera, mode: cmd.mode } } : doc;
    case "setView":
      return VIEWS.some((v) => v.key === cmd.view) ? { ...doc, camera: { ...doc.camera, view: cmd.view } } : doc;
    case "goShot": {
      const pose = poseFor(doc.subject, cmd.shot);
      return pose ? { ...doc, camera: { ...doc.camera, pose, shot: cmd.shot } } : doc;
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
    case "setMood":
      return MOODS.includes(cmd.mood) ? { ...doc, mood: cmd.mood } : doc;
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
    case "setBottle":
      return `bottle:${Object.keys(cmd.patch).sort().join(",")}`;
    case "setImportHeight":
      return "importHeight";
    case "setPictureOptions":
      return `picture:${Object.keys(cmd.patch).sort().join(",")}`;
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

/**
 * What undo and redo never change: quality (a setting of this device rather than of the scene) and
 * the mood (fixed for the session; changing it means going back through the entry screen).
 */
const keepDeviceSettings = (restored: StudioDoc, current: StudioDoc): StudioDoc =>
  restored.quality === current.quality && restored.mood === current.mood ? restored : { ...restored, quality: current.quality, mood: current.mood };

export function apply(h: History, cmd: Command, now: number): History {
  const next = reduce(h.present, cmd);
  if (next === h.present || sameDoc(next, h.present)) return h;
  if (cmd.type === "setQuality" || cmd.type === "setMood") return { ...h, present: next }; // not an undo step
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

/** `from` is the version that was read: below DOC_VERSION means it was upgraded. */
export type ParseResult = { ok: true; doc: StudioDoc; from: number } | { ok: false; error: string };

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

const hex = (v: unknown, at: string): string => (typeof v === "string" && HEX.test(v) ? v : fail(`${at} must be a colour like #3a3a40`));

/** The product part of a version 2 or 3 document (version 2 had no picture product). */
function readSubject(sub: Record<string, unknown>, v: number): SubjectState {
  const id = oneOf(sub.id, "subject.id", PRODUCT_IDS);
  const b = obj(sub.bottle, "subject.bottle");
  const w = obj(sub.watch, "subject.watch");
  const r = obj(sub.ring, "subject.ring");
  let im: ImportRef | null = null;
  if (sub.import !== null) {
    const i = obj(sub.import, "subject.import");
    const key = typeof i.key === "string" && IMPORT_KEY.test(i.key) ? i.key : fail("subject.import.key is not a product key");
    const name = typeof i.name === "string" && i.name.length > 0 && i.name.length <= LIMITS.import.nameLength ? i.name : fail("subject.import.name must be a short name");
    const aspect = num(i.aspect, "subject.import.aspect", LIMITS.import.aspect);
    im = { key, name, aspect, heightCm: num(i.heightCm, "subject.import.heightCm", [LIMITS.import.heightCm[0], importMaxHeightCm(aspect)]) };
  }
  if (id === "import" && !im) fail("subject.id is import but there is no imported model");
  let pic: PictureRef | null = null;
  if (v >= 3 && sub.picture !== null) {
    const p = obj(sub.picture, "subject.picture");
    const P = LIMITS.picture;
    const key = typeof p.key === "string" && IMPORT_KEY.test(p.key) ? p.key : fail("subject.picture.key is not a product key");
    const name = typeof p.name === "string" && p.name.length > 0 && p.name.length <= P.nameLength ? p.name : fail("subject.picture.name must be a short name");
    const aspect = num(p.aspect, "subject.picture.aspect", P.aspect);
    const cardAspect = num(p.cardAspect, "subject.picture.cardAspect", P.aspect);
    const rung = oneOf(p.rung, "subject.picture.rung", RUNGS);
    pic = {
      key,
      name,
      rung,
      suggested: oneOf(p.suggested, "subject.picture.suggested", SUGGESTED),
      heightCm: num(p.heightCm, "subject.picture.heightCm", [P.heightCm[0], importMaxHeightCm(pictureAspect({ rung, aspect, cardAspect }))]),
      aspect,
      cardAspect,
      material: oneOf(p.material, "subject.picture.material", PICTURE_MATERIALS),
      thicknessMm: num(p.thicknessMm, "subject.picture.thicknessMm", P.thicknessMm),
      wrap: bool(p.wrap, "subject.picture.wrap"),
      // added with Relief: a document saved before it has none, which means the default
      reliefDepth: p.reliefDepth === undefined ? RELIEF_DEFAULT : num(p.reliefDepth, "subject.picture.reliefDepth", P.reliefDepth),
    };
  }
  if (id === "picture" && !pic) fail("subject.id is picture but there is no picture product");
  return {
    id,
    bottle: {
      heightCm: num(b.heightCm, "subject.bottle.heightCm", LIMITS.bottle.heightCm),
      shoulder: num(b.shoulder, "subject.bottle.shoulder", LIMITS.bottle.shoulder),
      tint: hex(b.tint, "subject.bottle.tint"),
      liquid: hex(b.liquid, "subject.bottle.liquid"),
    },
    watch: { metal: oneOf(w.metal, "subject.watch.metal", WATCH_METALS), dial: hex(w.dial, "subject.watch.dial"), strap: hex(w.strap, "subject.watch.strap") },
    ring: { metal: oneOf(r.metal, "subject.ring.metal", RING_METALS), gem: oneOf(r.gem, "subject.ring.gem", GEMS) },
    import: im,
    picture: pic,
  };
}

/**
 * Checks a parsed JSON value and builds a clean document from it. Unknown extra fields are
 * dropped; anything missing, of the wrong type or out of range is an error naming the field.
 */
export function validateDoc(raw: unknown): ParseResult {
  try {
    const d = obj(raw, "the setup");
    if (d.v !== DOC_VERSION && d.v !== 1 && d.v !== 2 && d.v !== 3) fail(`version ${JSON.stringify(d.v)} is not supported (expected ${DOC_VERSION})`);
    // before version 4 there was only Noir
    const mood: Mood = d.v === DOC_VERSION ? oneOf(d.mood, "mood", MOODS) : oneOf(d.mood, "mood", ["noir"] as const);
    const flag = obj(obj(d.identity, "identity").flag, "identity.flag");
    if (flag.country !== "GH" || flag.visible !== true) fail("identity.flag must be the Ghana flag, visible");
    const bd = obj(d.backdrop, "backdrop");
    const color = typeof bd.color === "string" && HEX.test(bd.color) ? bd.color : fail("backdrop.color must be a colour like #3a3a40");
    oneOf(bd.kind, "backdrop.kind", ["cyc"] as const);
    const sub = obj(d.subject, "subject");
    const spin = bool(sub.spin, "subject.spin");
    // Version 1 had only the bottle and no parameters: it is upgraded with the defaults.
    const subject: StudioDoc["subject"] = d.v === 1 ? { ...defaultSubject(), spin } : { ...readSubject(sub, d.v as number), spin };
    if (d.v === 1) oneOf(sub.id, "subject.id", ["bottle"] as const);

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
      mood,
      identity: { flag: { country: "GH", visible: true } },
      backdrop: { color, kind: "cyc" },
      subject,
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
    return { ok: true, doc, from: d.v as number };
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
