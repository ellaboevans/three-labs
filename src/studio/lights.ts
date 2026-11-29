import { Color } from "three";

export type LightId = "key" | "fill" | "rim";
export type Vec3 = [number, number, number];
/** Rectangular softbox, tall strip box (the usual choice for bottles), or octabox. */
export type BoxShape = "rect" | "strip" | "octa";

/** Emitting-panel width and height for a shape at a given size. */
export function panelDims(shape: BoxShape, size: number): [number, number] {
  if (shape === "strip") return [size * 0.4, size * 1.3];
  if (shape === "octa") return [size, size];
  return [size, size * 0.75];
}

export interface LightCfg {
  id: LightId;
  label: string;
  accent: string;
  pos: Vec3;
  /** RectAreaLight intensity (nits). Roughly 5-15 is a normal softbox here. */
  intensity: number;
  /** Colour temperature in kelvin. */
  temp: number;
  /** Overall scale of the box in world units. */
  size: number;
  shape: BoxShape;
  on: boolean;
}

export const SUBJECT_Y = 0.85; // where every light and the camera aim
/** How close a softbox may come to the subject (the turntable is 1.15 m across): drags and the photographer both keep to it. */
export const KEEP_OUT = 1.9;

/** Tanner Helland's blackbody approximation, returned as a linear colour. */
export function kelvinToColor(kelvin: number): Color {
  const t = kelvin / 100;
  const clamp = (v: number) => Math.min(255, Math.max(0, v));
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  return new Color(clamp(r) / 255, clamp(g) / 255, clamp(b) / 255).convertSRGBToLinear();
}

export const DEFAULT_LIGHTS: Record<LightId, LightCfg> = {
  key: { id: "key", label: "Key", accent: "#ffb347", pos: [-2.4, 2.2, 2.4], intensity: 13, temp: 5400, size: 2, shape: "rect", on: true },
  fill: { id: "fill", label: "Fill", accent: "#6ec1ff", pos: [2.8, 1.2, 2.8], intensity: 3, temp: 6000, size: 2.4, shape: "rect", on: true },
  rim: { id: "rim", label: "Rim", accent: "#c084fc", pos: [1.8, 2.0, -2.4], intensity: 7, temp: 6500, size: 1.4, shape: "strip", on: true },
};

type LightPatch = Partial<Omit<LightCfg, "id" | "label" | "accent">>;

export interface Preset {
  label: string;
  blurb: string;
  backdrop: string;
  /** Black cards beside the subject: they make the dark glass body and bright edge lines. */
  flags: boolean;
  lights: Record<LightId, LightPatch>;
}

/** Positions are relative to a subject at the origin, camera at +z. */
export const PRESETS: Record<string, Preset> = {
  rembrandt: {
    label: "Rembrandt",
    blurb: "Key high at 45°, soft fill opposite, a strip rim to edge the glass.",
    backdrop: "#3a3a40",
    flags: false,
    lights: {
      key: { pos: [-2.4, 2.2, 2.4], intensity: 13, temp: 5400, size: 2, shape: "rect", on: true },
      fill: { pos: [2.8, 1.2, 2.8], intensity: 3, temp: 6000, size: 2.4, shape: "rect", on: true },
      rim: { pos: [1.8, 2.0, -2.4], intensity: 7, temp: 6500, size: 1.4, shape: "strip", on: true },
    },
  },
  stripedge: {
    label: "Glass edge",
    blurb: "Two strip boxes behind the sides and black cards in front: dark glass, bright edge lines.",
    backdrop: "#17171b",
    flags: true,
    lights: {
      key: { pos: [-2.2, 1.5, -0.9], intensity: 16, temp: 5600, size: 1.7, shape: "strip", on: true },
      fill: { pos: [2.2, 1.5, -0.9], intensity: 16, temp: 5600, size: 1.7, shape: "strip", on: true },
      rim: { pos: [0, 2.9, 1.2], intensity: 5, temp: 5600, size: 1.8, shape: "octa", on: true },
    },
  },
  butterfly: {
    label: "Butterfly",
    blurb: "An octabox straight on and high, a low fill under it.",
    backdrop: "#d8d4cc",
    flags: false,
    lights: {
      key: { pos: [0, 2.9, 2.6], intensity: 11, temp: 5600, size: 2.2, shape: "octa", on: true },
      fill: { pos: [0, 0.5, 2.8], intensity: 4, temp: 5600, size: 2.4, shape: "rect", on: true },
      rim: { pos: [1.8, 2.0, -2.4], intensity: 0, temp: 6500, size: 1.4, shape: "strip", on: false },
    },
  },
  clamshell: {
    label: "Clamshell",
    blurb: "Two lights above and below the lens. Even, flattering, glossy.",
    backdrop: "#e9e6e0",
    flags: false,
    lights: {
      key: { pos: [0, 2.4, 2.5], intensity: 9, temp: 5600, size: 2.4, shape: "rect", on: true },
      fill: { pos: [0, 0.35, 2.5], intensity: 6, temp: 5600, size: 2.4, shape: "rect", on: true },
      rim: { pos: [2.2, 1.6, -2.4], intensity: 4, temp: 6500, size: 1.2, shape: "strip", on: true },
    },
  },
  highkey: {
    label: "High-key",
    blurb: "Big, bright and even. Almost no shadow.",
    backdrop: "#f4f2ee",
    flags: false,
    lights: {
      // A white backdrop reflects most of this straight back into the lens, so it needs far less power.
      key: { pos: [-2.4, 1.9, 2.4], intensity: 7, temp: 5600, size: 2.8, shape: "rect", on: true },
      fill: { pos: [2.4, 1.9, 2.4], intensity: 7, temp: 5600, size: 2.8, shape: "rect", on: true },
      rim: { pos: [0, 2.6, -2.4], intensity: 5, temp: 5600, size: 2.4, shape: "rect", on: true },
    },
  },
  rimlit: {
    label: "Rim-lit",
    blurb: "Two strip lights behind the bottle trace its edges.",
    backdrop: "#17171b",
    flags: true,
    lights: {
      key: { pos: [-2.3, 1.5, -2.2], intensity: 18, temp: 6800, size: 1.4, shape: "strip", on: true },
      fill: { pos: [2.3, 1.5, -2.2], intensity: 18, temp: 4200, size: 1.4, shape: "strip", on: true },
      rim: { pos: [0, 1.4, 3.0], intensity: 1.2, temp: 5600, size: 2.4, shape: "rect", on: true },
    },
  },
};

export const BACKDROPS = [
  { name: "Snow", color: "#f1efea" },
  { name: "Stone", color: "#9a9890" },
  { name: "Slate", color: "#3a3a40" },
  { name: "Ink", color: "#17171b" },
  { name: "Sage", color: "#7d8a74" },
  { name: "Clay", color: "#b9785a" },
  { name: "Navy", color: "#1f3350" },
];
