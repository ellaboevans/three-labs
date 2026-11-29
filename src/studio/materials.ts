/**
 * The shared material library (ADR-003 §4, ADR-006 §5): the seven material classes a product
 * can be made of, as plain data. `materialsLib.tsx` turns an entry into a three.js material with
 * the studio's reflections applied. Products never write their own material numbers.
 *
 * `env` scales the reflection map (the picture of the softboxes) for that surface.
 */
import type { MaterialClass } from "./products/catalog";

export interface SurfaceDef {
  color: string;
  roughness: number;
  metalness: number;
  env: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  /** Index of refraction, for glass and gems. */
  ior?: number;
}

export const METALS = {
  gold: { color: "#c9a45c", roughness: 0.2, metalness: 1, env: 1.05 },
  roseGold: { color: "#c98f77", roughness: 0.2, metalness: 1, env: 1.05 },
  platinum: { color: "#d9dadd", roughness: 0.16, metalness: 1, env: 1.05 },
  /** Brushed stainless steel: watch cases. */
  steel: { color: "#b9bdc3", roughness: 0.34, metalness: 1, env: 1 },
  /** Polished steel: bezels, hands, hour markers. */
  steelPolished: { color: "#d4d7dc", roughness: 0.07, metalness: 1, env: 1.15 },
  goldPolished: { color: "#d3ad62", roughness: 0.07, metalness: 1, env: 1.15 },
  /** Satin: watch hands and hour markers, which must stay readable from any angle. */
  steelSatin: { color: "#e3e5e8", roughness: 0.45, metalness: 0.85, env: 1 },
  goldSatin: { color: "#e0bd76", roughness: 0.45, metalness: 0.85, env: 1 },
  /** Black coated steel. */
  blackSteel: { color: "#1d1e21", roughness: 0.38, metalness: 1, env: 0.9 },
  blackPolished: { color: "#2a2b2f", roughness: 0.1, metalness: 1, env: 1.1 },
} satisfies Record<string, SurfaceDef>;
export type MetalFinish = keyof typeof METALS;

export const GLASSES = {
  /** Bottle glass: refracts in Camera view, a reflective stand-in elsewhere. */
  bottle: { color: "#ffffff", roughness: 0, metalness: 0, env: 1.4, ior: 1.5 },
  /** Sapphire watch crystal: flat, so it needs reflections but no refraction. Coated, so its glare is weak. */
  crystal: { color: "#000000", roughness: 0, metalness: 0, env: 0.28, ior: 1.77 },
} satisfies Record<string, SurfaceDef>;
export type GlassKind = keyof typeof GLASSES;

export const PLASTICS = {
  /** The turntable's black acrylic. */
  acrylic: { color: "#0a0a0c", roughness: 0.08, metalness: 0, env: 1, clearcoat: 1 },
  /** The liquid inside the bottle: a glossy coloured body. Its colour comes from the product. */
  liquid: { color: "#8a3b0c", roughness: 0.1, metalness: 0, env: 0.7, clearcoat: 1, clearcoatRoughness: 0.04 },
} satisfies Record<string, SurfaceDef>;
export type PlasticKind = keyof typeof PLASTICS;

/** Painted, lacquered or printed surfaces with a soft sheen: watch dials. */
export const MATTE: SurfaceDef = { color: "#808080", roughness: 0.55, metalness: 0.15, env: 0.35 };
/** Paper labels. */
export const PAPER: SurfaceDef = { color: "#ffffff", roughness: 0.72, metalness: 0, env: 0.25 };

export const FABRICS = {
  /** Leather straps: a fine grain and a low sheen. */
  leather: { color: "#3b2a20", roughness: 0.62, metalness: 0, env: 0.3 },
} satisfies Record<string, SurfaceDef>;
export type FabricKind = keyof typeof FABRICS;

/**
 * The photographer's clothes, skin and shoes (crew/rig.ts, Phase 7): one matte surface; the colours
 * are the mesh's own vertex colours. Lit like the stands by the room's fill (ADR-002), not by the
 * products' reflection map.
 */
export const CLOTH: SurfaceDef = { color: "#ffffff", roughness: 0.86, metalness: 0, env: 0 };

export interface GemDef {
  /** Body colour: tints everything the stone returns. */
  color: string;
  ior: number;
  /** How bright the internal reflections are. */
  brilliance: number;
  /** 0..1: how much of the spectral tint on the inner facets shows. Diamond disperses most. */
  fire: number;
}
/** Refractive indices are the usual textbook values. */
export const GEM_DEFS = {
  diamond: { color: "#ffffff", ior: 2.42, brilliance: 2.4, fire: 1 },
  ruby: { color: "#e2143c", ior: 1.77, brilliance: 2.0, fire: 0.25 },
  emerald: { color: "#12a85e", ior: 1.58, brilliance: 1.8, fire: 0.2 },
  sapphire: { color: "#1f4fd0", ior: 1.77, brilliance: 2.0, fire: 0.25 },
} satisfies Record<string, GemDef>;

/**
 * Surfaces for products made from a picture (Phase 3, ADR-006 §5): the picture is the colour, and
 * the class the user picks sets how it reflects. `opacity` below 1 is see-through (glass);
 * `grain` adds the fabric's surface texture.
 */
export interface PictureSurfaceDef {
  roughness: number;
  metalness: number;
  env: number;
  clearcoat?: number;
  opacity?: number;
  grain?: boolean;
}
export const PICTURE_SURFACES = {
  plastic: { roughness: 0.3, metalness: 0, env: 0.8, clearcoat: 0.6 },
  glass: { roughness: 0.04, metalness: 0, env: 1.3, clearcoat: 1, opacity: 0.6 },
  metal: { roughness: 0.28, metalness: 1, env: 1.1 },
  matte: { roughness: 0.85, metalness: 0, env: 0.3 },
  paper: { roughness: 0.72, metalness: 0, env: 0.25 },
  fabric: { roughness: 0.95, metalness: 0, env: 0.2, grain: true },
} satisfies Record<string, PictureSurfaceDef>;

/* ------------------------------------------------------------------ */
/* Traced counterparts (Phase 8b, ADR-011)                             */
/* ------------------------------------------------------------------ */

/**
 * How a surface is drawn by the path-traced Render. Every class above has one (tested), so a
 * product never writes its own numbers for the Render either (RULES 28a).
 *
 * Where the live look is a trick, the traced surface is the physical thing instead, and the two
 * pictures differ on purpose:
 * - **Glass** is a thin wall that light passes straight through (a hollow bottle, a watch
 *   crystal), not the live view's refraction pass or its additive stand-in.
 * - **A gem** is a solid stone that refracts at its true index (the live view caps it at 2.33 and
 *   fakes the sparkle with inner mirrors, which the Render leaves out).
 * - **No clear coat anywhere.** With the WebGL tracer on Chrome and an Apple M3, a clear-coated
 *   surface renders black whenever the tracer's shader is freshly compiled (found in the 8b
 *   spike; the cause is below the library and not established). Coated surfaces (the liquid, the
 *   acrylic turntable, picture plastics) are traced as plain glossy surfaces on both tracers, so
 *   both make the same picture.
 * - **No grain or bump.** The tracer reads no bump maps: leather, paper and the cyc are smooth.
 */
export interface TracedDef {
  /** Null: the colour comes from the product (a parameter, or the picture itself). */
  color: string | null;
  roughness: number;
  metalness: number;
  /** 0 opaque (the default), 1 lets all light through. */
  transmission?: number;
  ior?: number;
  /** 0: a thin wall, light passes straight through. Above 0: a solid, light bends and is tinted with depth. */
  thickness?: number;
  /** For a solid: the colour light takes on, and the depth (set units) at which it has. */
  attenuationColor?: string;
  attenuationDistance?: number;
  /** Strength of the mirror-like reflection, 1 by default. */
  specularIntensity?: number;
  /** Drawn from both sides (open shells: a label, a thin wall). */
  doubleSided?: boolean;
}

/** How far a glass tint shows in a thin wall (the wall is too thin to tint much). */
const THIN_TINT = 0.25;
const hexMix = (a: string, b: string, t: number) => {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
};

export const tracedMetal = (finish: MetalFinish): TracedDef => {
  const d = METALS[finish];
  return { color: d.color, roughness: d.roughness, metalness: d.metalness };
};
export const tracedGlass = (kind: GlassKind, tint?: string): TracedDef => ({
  color: tint ? hexMix("#ffffff", tint, THIN_TINT) : "#ffffff",
  roughness: 0,
  metalness: 0,
  transmission: 1,
  ior: GLASSES[kind].ior,
  thickness: 0,
  // a coated watch crystal reflects weakly; bottle glass fully
  specularIntensity: kind === "crystal" ? 0.35 : 1,
  doubleSided: true,
});
export const tracedPlastic = (kind: PlasticKind, color?: string): TracedDef => {
  const d = PLASTICS[kind];
  return { color: color ?? d.color, roughness: d.roughness, metalness: d.metalness };
};
export const tracedMatte = (color: string): TracedDef => ({ color, roughness: MATTE.roughness, metalness: MATTE.metalness });
/** Paper: the print is the colour (the caller's picture). */
export const tracedPaper = (): TracedDef => ({ color: null, roughness: PAPER.roughness, metalness: PAPER.metalness, doubleSided: true });
export const tracedFabric = (kind: FabricKind, color?: string): TracedDef => {
  const d = FABRICS[kind];
  return { color: color ?? d.color, roughness: d.roughness, metalness: d.metalness };
};
/** How deep a coloured stone must be for its colour to show fully, set units (a one-carat stone is about 0.1 across). */
const GEM_TINT_DEPTH = 0.12;
export const tracedGem = (gem: keyof typeof GEM_DEFS): TracedDef => {
  const d = GEM_DEFS[gem];
  const clear = d.color.toLowerCase() === "#ffffff";
  return {
    color: "#ffffff",
    roughness: 0,
    metalness: 0,
    transmission: 1,
    ior: d.ior, // the true index: the tracer has no 2.33 limit
    thickness: 0.1,
    attenuationColor: d.color,
    attenuationDistance: clear ? Infinity : GEM_TINT_DEPTH,
  };
};
/** A product made from a picture: the picture (or a plain colour) is the colour, the class sets the finish. */
export const tracedPicture = (kind: keyof typeof PICTURE_SURFACES): TracedDef => {
  const d: PictureSurfaceDef = PICTURE_SURFACES[kind];
  const seeThrough = d.opacity !== undefined && d.opacity < 1;
  return {
    color: null,
    roughness: d.roughness,
    metalness: d.metalness,
    ...(seeThrough ? { transmission: 1 - d.opacity!, ior: GLASSES.bottle.ior, thickness: 0 } : {}),
    doubleSided: true,
  };
};
/**
 * Bounces a traced ray is followed for. A cut stone needs about 30 for light to find its way back
 * out (with 10 a diamond traces black); everything else is settled by 10.
 */
export const TRACED_BOUNCES = { standard: 10, gem: 30 } as const;

/**
 * The set's own surfaces as the Render draws them. They mirror the numbers in `set.tsx` and
 * `subject.tsx` (the set is not on the material library yet: ADR-003 §4), without bump or coat.
 */
export const TRACED_SET = {
  /** The painted cyc: the colour is the document's backdrop colour. */
  backdrop: { color: null, roughness: 0.92, metalness: 0, doubleSided: true },
  cycTrim: { color: "#d8d6d0", roughness: 0.8, metalness: 0 },
  turntable: tracedPlastic("acrylic"),
  ball: { color: "#e2e2e7", roughness: 0.05, metalness: 1 },
  cube: { color: "#d8c3a3", roughness: 0.42, metalness: 0 },
  drum: { color: "#1c1c20", roughness: 0.3, metalness: 0.2 },
  card: { color: "#050506", roughness: 0.9, metalness: 0 },
  cardStand: { color: "#1b1b1f", roughness: 0.5, metalness: 0 },
  cardBase: { color: "#18181b", roughness: 0.6, metalness: 0.4 },
} satisfies Record<string, TracedDef>;

/** Every class in the library, with the names of its entries. */
export const MATERIAL_LIBRARY: Record<MaterialClass, string[]> = {
  glass: Object.keys(GLASSES),
  metal: Object.keys(METALS),
  plastic: Object.keys(PLASTICS),
  matte: ["matte"],
  paper: ["paper"],
  fabric: Object.keys(FABRICS),
  gem: Object.keys(GEM_DEFS),
};
