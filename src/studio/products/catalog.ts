/**
 * The product abstraction (SPEC §8, PRD-005, ADR-006). Plain data and pure functions only, so it
 * is unit-tested and the scene document's reducer can use it.
 *
 * Every product, whatever rung it came from, is described the same way: real size in centimetres,
 * pivot at its base, a collision proxy, a category, the material classes it uses, and what the
 * rung can and cannot do. The studio draws all of them on the turntable at one magnification.
 */
import type { CamPose, Shot } from "../shots";
import { WATCH_TRIBUTE_CREDIT } from "./credit";
import { BOTTLE_DETAIL_ABOVE_LABEL, bottleShape } from "./shapes";

/**
 * The tabletop set (turntable, softboxes, shots) is drawn larger than life inside the walk-around
 * room: one real centimetre of product is SET_SCALE centimetres on the set. It is the same for
 * every product, so their sizes are right relative to each other. (ADR-006 "Phase 2 notes".)
 */
export const SET_SCALE = 16;
/** Real centimetres to set units (metres on the set). */
export const cmToSet = (cm: number) => (cm / 100) * SET_SCALE;
/** Height of the turntable's top above the floor, in set units. Products stand on it. */
export const TURNTABLE_TOP = 0.08;
/** Turntable radius in set units; 7.2 cm of real product. */
export const TURNTABLE_RADIUS = 1.15;

export type MaterialClass = "glass" | "metal" | "plastic" | "matte" | "paper" | "fabric" | "gem";
export type Rung = "preset" | "card" | "revolve" | "relief" | "import";
export type Category = "round" | "flat" | "tall" | "small";
export const PRESET_IDS = ["bottle", "watch", "ring"] as const;
export type PresetId = (typeof PRESET_IDS)[number];
export const PRESET_NAMES: Record<PresetId, string> = { bottle: "Bottle", watch: "Watch", ring: "Jewellery" };
export const PRODUCT_IDS = [...PRESET_IDS, "import", "picture"] as const;
export type ProductId = (typeof PRODUCT_IDS)[number];

export interface Product {
  id: ProductId;
  name: string;
  rung: Rung;
  /** Built from code, a validated GLB the user brought, or made from the user's picture. */
  geometry: "procedural" | "glb" | "picture";
  materials: MaterialClass[];
  /** Real height. */
  heightCm: number;
  /** Always the centre of the base: products stand on the turntable. */
  pivot: "base";
  /** Collision proxy: an upright cylinder around the product, real centimetres. */
  collision: { shape: "cylinder"; radiusCm: number; heightCm: number };
  category: Category;
  /** The detail a macro shot is for (label, dial, gem): its height above the base, its size, and the angle it is best seen from. */
  detailCm: number;
  detailSizeCm: number;
  /** Degrees above level the macro looks down from. 0 for a detail on the front; a stone on top is seen from above. */
  detailElevation: number;
  /** How far in front of the turntable's axis the camera focuses: the product's near face, or its detail. */
  focusCm: number;
  /** Shown with the product when present (the watch's tribute credit). */
  credit?: string;
}

/** What each rung is, in the words shown to the user (RULES 7). */
export const RUNG_INFO: Record<Rung, { label: string; limits: string }> = {
  preset: { label: "Preset", limits: "Built in code as a full 3D object. Looks right from every side." },
  import: { label: "Import", limits: "Your own 3D model, shown as it was made. It stays on this device. Animations are not played." },
  card: {
    label: "Card",
    limits: "Your picture as a flat cut-out with a little thickness. Right from the front; from the side it is plainly a thin card.",
  },
  revolve: {
    label: "Revolve",
    limits:
      "Your outline spun into a round solid, with your picture on the front and mirrored on the back. Only right for round things (bottles, jars, cans); anything else looks wrong from the side.",
  },
  relief: {
    label: "Relief",
    limits:
      "Your picture pushed out into a bas-relief using a depth estimate made on this device: estimated depth, front only. It has no back (the back is flat), it breaks down past about 25° off to the side, and the estimate is weak on glass and mirror-like things.",
  },
};

/* ------------------------------------------------------------------ */
/* Parameters of the three presets and of an import                    */
/* ------------------------------------------------------------------ */

export interface BottleParams {
  /** Total height with the cap, real centimetres. */
  heightCm: number;
  /** 0 is a long sloping shoulder, 1 a short square one. */
  shoulder: number;
  /** Glass tint, "#rrggbb". Seen where the glass refracts (Camera view). */
  tint: string;
  /** Liquid colour, "#rrggbb". */
  liquid: string;
}
export const WATCH_METALS = ["steel", "gold", "black"] as const;
export type WatchMetal = (typeof WATCH_METALS)[number];
export interface WatchParams {
  metal: WatchMetal;
  /** Dial colour, "#rrggbb". */
  dial: string;
  /** Strap colour, "#rrggbb". */
  strap: string;
}
export const RING_METALS = ["gold", "platinum", "rose"] as const;
export type RingMetal = (typeof RING_METALS)[number];
export const GEMS = ["diamond", "ruby", "emerald", "sapphire"] as const;
export type GemKind = (typeof GEMS)[number];
export interface RingParams {
  metal: RingMetal;
  gem: GemKind;
}
export interface ImportRef {
  /** Key of the file in this device's product store (first 16 hex digits of its SHA-256). */
  key: string;
  /** The file's name, for display only. */
  name: string;
  /** Real height the user wants it shown at. */
  heightCm: number;
  /** Widest horizontal extent divided by height. */
  aspect: number;
}

/** A product made from the user's picture (Phase 3). The picture itself is stored on this device, not in the document. */
export const PICTURE_MATERIALS = ["plastic", "glass", "metal", "matte", "paper", "fabric"] as const;
export type PictureMaterial = (typeof PICTURE_MATERIALS)[number];
export type PictureRung = "card" | "revolve" | "relief";
/** What the analysis can suggest. Relief is never suggested: the user asks for it (PHASES 8a). */
export type SuggestedRung = "card" | "revolve";
export interface PictureRef {
  /** Key of the picture in this device's product store (first 16 hex digits of its SHA-256). */
  key: string;
  /** For display only. */
  name: string;
  /** The rung in use, and the one the analysis suggested (they differ when the user overrode it). */
  rung: PictureRung;
  suggested: SuggestedRung;
  /** Real height the user wants it shown at. */
  heightCm: number;
  /** Width over height: of the main part (Revolve spins that), and of every piece a Card keeps. */
  aspect: number;
  cardAspect: number;
  /** What it is made of (chosen by the user; never guessed from the pixels, ADR-006 §5). */
  material: PictureMaterial;
  /** Card only: real thickness. */
  thicknessMm: number;
  /** Whether the picture also shows on the back (mirrored); otherwise the back is a plain colour. */
  wrap: boolean;
  /** Relief only: how far the depth map pushes the front out, 0 (a flat slab) to 1 (half the object's width). */
  reliefDepth: number;
}

/** The existing bottle: 1.828 set units tall. */
export const BOTTLE_REF_CM = 11.425;
export const DEFAULT_BOTTLE: BottleParams = { heightCm: BOTTLE_REF_CM, shoulder: 0.5, tint: "#cfe8e4", liquid: "#8a3b0c" };
export const DEFAULT_WATCH: WatchParams = { metal: "gold", dial: "#111214", strap: "#6d3418" };
export const DEFAULT_RING: RingParams = { metal: "gold", gem: "diamond" };

export const PRODUCT_LIMITS = {
  bottle: { heightCm: [10.5, 15], shoulder: [0, 1] },
  // down to 2 mm tall so that flat things (a coin, a card lying down) can still fit the turntable
  import: { heightCm: [0.2, 20], aspect: [0.02, 20], nameLength: 80 },
  picture: { heightCm: [0.2, 20], aspect: [0.02, 20], thicknessMm: [0.3, 40], reliefDepth: [0, 1], nameLength: 80 },
} as const;
/** The widest an import may be on the turntable, real centimetres. */
export const IMPORT_MAX_WIDTH_CM = 13;

export const BOTTLE_TINTS = [
  { name: "Clear", color: "#cfe8e4" },
  { name: "Smoke", color: "#8d9296" },
  { name: "Amber", color: "#d99a4e" },
  { name: "Green", color: "#7fb08a" },
  { name: "Blue", color: "#7aa3d6" },
];
export const BOTTLE_LIQUIDS = [
  { name: "Amber", color: "#8a3b0c" },
  { name: "Rosé", color: "#b5475a" },
  { name: "Gold", color: "#b98a1e" },
  { name: "Aqua", color: "#1f7f86" },
  { name: "Ink", color: "#23203a" },
];
export const WATCH_DIALS = [
  { name: "Black", color: "#111214" },
  { name: "Blue", color: "#1a3fb0" },
  { name: "Red", color: "#8c1b1f" },
  { name: "Navy", color: "#16324a" },
  { name: "Silver", color: "#c9ccd0" },
  { name: "Green", color: "#1f4a38" },
  { name: "Cream", color: "#e6dcc4" },
];
export const WATCH_STRAPS = [
  { name: "Brown", color: "#6d3418" },
  { name: "Dark brown", color: "#3b2a20" },
  { name: "Black", color: "#141416" },
  { name: "Tan", color: "#9b6a3c" },
  { name: "Olive", color: "#4a5238" },
  { name: "Navy", color: "#1c2a44" },
];

/** The largest height an import of this shape may have: it must fit the turntable. */
export function importMaxHeightCm(aspect: number): number {
  const [lo, hi] = PRODUCT_LIMITS.import.heightCm;
  return Math.max(lo, Math.min(hi, IMPORT_MAX_WIDTH_CM / Math.max(aspect, 1e-6)));
}

/** The width over height of a picture product as made: Revolve spins the main part; Card and Relief keep every piece. */
export const pictureAspect = (p: Pick<PictureRef, "rung" | "aspect" | "cardAspect">) => (p.rung === "revolve" ? p.aspect : p.cardAspect);

/**
 * Starting settings for a picture product, from the rung and the outline's shape: a height for its
 * category (a tall round thing 14 cm, a squat one 9 cm, a card 12 cm), the default material for
 * the rung (Revolve: plastic, Card: paper), 2 mm thick for a card, picture on both sides.
 * Starting values only: the material is the user's choice and is never guessed from the pixels.
 */
export function pictureDefaults(rung: PictureRung, aspect: number): Pick<PictureRef, "heightCm" | "material" | "thicknessMm" | "wrap" | "reliefDepth"> {
  const flat = rung !== "revolve";
  const want = flat ? 12 : aspect < 0.6 ? 14 : 9;
  // the starting material comes from the rung, never from the pixels (ADR-006 §5): paper card, matte relief, plastic revolve
  return { heightCm: round2(Math.min(want, importMaxHeightCm(aspect))), material: rung === "card" ? "paper" : rung === "relief" ? "matte" : "plastic", thicknessMm: 2, wrap: true, reliefDepth: 0.35 };
}

/**
 * Scale sanity for an import (ADR-006 §8). glTF is in metres, so `heightM` is the model's real
 * height if its author kept to that. When it fits the tabletop set it is shown at that size;
 * otherwise it is fitted and the caller says so.
 */
export function fitImport(heightM: number, aspect: number): { heightCm: number; fitted: "none" | "shrunk" | "enlarged" } {
  const real = heightM * 100;
  const [lo] = PRODUCT_LIMITS.import.heightCm;
  const max = importMaxHeightCm(aspect);
  if (real > max) return { heightCm: round2(Math.min(max, 12)), fitted: "shrunk" };
  if (real < lo) return { heightCm: round2(Math.min(max, 5)), fitted: "enlarged" };
  return { heightCm: round2(real), fitted: "none" };
}

/** Everything the scene document holds about the product on the turntable. */
export interface SubjectState {
  id: ProductId;
  bottle: BottleParams;
  watch: WatchParams;
  ring: RingParams;
  import: ImportRef | null;
  picture: PictureRef | null;
}

/* Fixed real sizes of the watch and ring (their geometry is authored in millimetres). */
/* detail: the dial (centre height, and a little more than its 34 mm across); the stone and its claws. */
export const WATCH_CM = { height: 6.5, radius: 3.0, detail: 3.75, detailSize: 4.8 };
export const RING_CM = { height: 2.55, radius: 1.1, detail: 2.47, detailSize: 0.95 };

/** The product currently on the turntable, described the same way whatever it is. */
export function productOf(s: SubjectState): Product {
  switch (s.id) {
    case "bottle":
      return {
        id: "bottle", name: "Bottle", rung: "preset", geometry: "procedural",
        materials: ["glass", "plastic", "paper", "metal"],
        heightCm: s.bottle.heightCm, pivot: "base",
        collision: { shape: "cylinder", radiusCm: 2.94, heightCm: s.bottle.heightCm },
        category: "tall",
        // the brand line on the label; it follows the body as the bottle's shape changes
        detailCm: ((bottleShape(s.bottle).labelY + BOTTLE_DETAIL_ABOVE_LABEL) / SET_SCALE) * 100,
        detailSizeCm: 3.125, // the label's height
        detailElevation: 0,
        focusCm: 2.8125, // the label, on the front of the glass
      };
    case "watch":
      return {
        id: "watch", name: "Watch", rung: "preset", geometry: "procedural",
        materials: ["metal", "glass", "matte", "fabric"],
        heightCm: WATCH_CM.height, pivot: "base",
        collision: { shape: "cylinder", radiusCm: WATCH_CM.radius, heightCm: WATCH_CM.height },
        category: "round", detailCm: WATCH_CM.detail, detailSizeCm: WATCH_CM.detailSize, detailElevation: 0, focusCm: WATCH_CM.radius,
        credit: WATCH_TRIBUTE_CREDIT,
      };
    case "ring":
      return {
        id: "ring", name: "Jewellery", rung: "preset", geometry: "procedural",
        materials: ["metal", "gem"],
        heightCm: RING_CM.height, pivot: "base",
        collision: { shape: "cylinder", radiusCm: RING_CM.radius, heightCm: RING_CM.height },
        category: "small", detailCm: RING_CM.detail, detailSizeCm: RING_CM.detailSize, detailElevation: 42, focusCm: 0.3,
      };
    case "import": {
      const im = s.import;
      const h = im ? im.heightCm : 10;
      const a = im ? im.aspect : 0.5;
      return {
        id: "import", name: im ? im.name : "Imported model", rung: "import", geometry: "glb",
        materials: [],
        heightCm: h, pivot: "base",
        collision: { shape: "cylinder", radiusCm: (h * a) / 2, heightCm: h },
        category: a > 1.5 ? "flat" : h <= 4 ? "small" : a < 0.6 ? "tall" : "round",
        detailCm: h / 2,
        detailSizeCm: Math.max(h, h * a) * 0.3,
        detailElevation: 0,
        focusCm: (h * a) / 2,
      };
    }
    case "picture": {
      const p = s.picture;
      const h = p ? p.heightCm : 10;
      const card = p?.rung === "card" || p?.rung === "relief";
      const a = p ? pictureAspect(p) : 0.5;
      const material: MaterialClass = p ? p.material : "plastic";
      return {
        id: "picture", name: p ? p.name : "My product", rung: p ? p.rung : "card", geometry: "picture",
        materials: [material],
        heightCm: h, pivot: "base",
        // a card spins on the turntable, so its collision cylinder is as wide as the card
        collision: { shape: "cylinder", radiusCm: (h * a) / 2, heightCm: h },
        category: card ? "flat" : h <= 4 ? "small" : a < 0.6 ? "tall" : "round",
        detailCm: h / 2,
        detailSizeCm: Math.max(h, h * a) * 0.4,
        detailElevation: 0,
        // a card is in focus on its front face; a round thing on its near side
        focusCm: card && p ? p.thicknessMm / 20 : (h * a) / 2,
      };
    }
  }
}

/* ------------------------------------------------------------------ */
/* Framing: the six shots, fitted to the product                       */
/* ------------------------------------------------------------------ */

/** A product's extent on the set, in set units measured from the turntable top. */
export interface Frame {
  height: number;
  radius: number;
  detailY: number;
  detailSize: number;
  /** Degrees. */
  detailElevation: number;
  /** Distance in front of the axis that the camera focuses on. */
  focus: number;
}
export function frameOf(p: Product): Frame {
  return {
    height: cmToSet(p.heightCm),
    radius: cmToSet(p.collision.radiusCm),
    detailY: cmToSet(p.detailCm),
    detailSize: cmToSet(p.detailSizeCm),
    detailElevation: p.detailElevation,
    focus: cmToSet(p.focusCm),
  };
}

/** The shots were composed for the reference bottle. */
const REF: Frame = { height: cmToSet(BOTTLE_REF_CM), radius: cmToSet(2.94), detailY: 0.82, detailSize: 0.5, detailElevation: 0, focus: 0.45 };
const round3 = (v: number) => Math.round(v * 1000) / 1000;
const round2 = (v: number) => Math.round(v * 100) / 100;

export const POSE_LIMITS = { az: [-180, 180], h: [0.2, 4.4], dist: [0.1, 9], focal: [24, 135], aperture: [1.4, 16], ty: [0, 3] } as const;
const clamp = (v: number, [a, b]: readonly [number, number]) => Math.min(b, Math.max(a, v));

/**
 * A named shot's pose for a given product: the same picture, scaled to the product's size. The
 * camera keeps its angle and lens; distance follows the product's larger dimension and the aim
 * point follows its height. The macro is composed for the product's detail instead (label, dial,
 * gem): it aims at it, from a distance that fits it, looking down on it if it is on top. For the
 * reference bottle this returns the shot unchanged.
 */
export function shotPose(shot: Shot, f: Frame): CamPose {
  const s = shot.pose;
  const kh = f.height / REF.height;
  // a product that is wide for its height (a ring, a watch on its strap) needs room at the sides
  const kd = Math.max(f.height, f.radius * 3) / REF.height;
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  if (same(kh, 1) && same(kd, 1) && same(f.detailY, REF.detailY) && same(f.detailSize, REF.detailSize) && f.detailElevation === 0) return { ...s };
  const T = TURNTABLE_TOP;
  if (shot.key === "macro") {
    const k = f.detailSize / REF.detailSize;
    const e = (f.detailElevation * Math.PI) / 180;
    const ty = T + f.detailY;
    const reach = s.dist * k;
    return {
      az: s.az,
      focal: s.focal,
      aperture: s.aperture,
      dist: round3(clamp(reach * Math.cos(e), POSE_LIMITS.dist)),
      ty: round3(clamp(ty, POSE_LIMITS.ty)),
      h: round3(clamp(ty + (s.h - s.ty) * k + reach * Math.sin(e), POSE_LIMITS.h)),
    };
  }
  const ty = T + (s.ty - T) * kh;
  return {
    az: s.az,
    focal: s.focal,
    aperture: s.aperture,
    dist: round3(clamp(s.dist * kd, POSE_LIMITS.dist)),
    ty: round3(clamp(ty, POSE_LIMITS.ty)),
    h: round3(clamp(ty + (s.h - s.ty) * kd, POSE_LIMITS.h)),
  };
}
