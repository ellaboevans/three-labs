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
