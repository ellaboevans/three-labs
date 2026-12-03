/**
 * The editor's templates (PRD-008 stage D, ADR-015 "Stage D"): a whole look for an edit, put on the
 * clips that are already there in one step ("applyTemplate"). Each is a recipe of things the editor
 * already has (a filter, effects, movements, transitions, title styles), written here; none is taken
 * from another editor, and none brings pictures, music or fonts with it (RULES 3, 28j).
 *
 * A template's words are placeholders in plain English; the user changes them.
 */
import type { Template } from "./project";

export interface NamedTemplate extends Template {
  id: string;
  name: string;
  /** What it is for, in a few words. */
  hint: string;
}

const NONE = { brightness: 0, contrast: 0, saturation: 0 };

export const TEMPLATES: readonly NamedTemplate[] = [
  {
    id: "clean-launch",
    name: "Clean launch",
    hint: "Bright and simple, gentle dissolves",
    frame: null,
    look: "vivid",
    adjust: { brightness: 0.04, contrast: 0.04, saturation: 0 },
    amounts: {},
    motions: ["zoomIn", "panRight", "zoomOut", "panLeft"],
    cuts: ["cross"],
    cutSeconds: 0.6,
    ramp: null,
    fadeIn: 0.4,
    fadeOut: 0.6,
    titles: [
      { text: "Introducing", style: "sans", size: "s", place: "top", color: "white", box: false, animIn: "slideDown", animOut: "fade", at: "start", seconds: 2.4 },
      { text: "Your product", style: "serif", size: "l", place: "middle", color: "white", box: false, animIn: "slideUp", animOut: "fade", at: "start", seconds: 2.8 },
    ],
  },
  {
    id: "luxury-noir",
    name: "Luxury noir",
    hint: "Dark, slow, a serif title",
    frame: null,
    look: "noir",
    adjust: NONE,
    amounts: { vignette: 0.55, grain: 0.25, bars: 0.6 },
    motions: ["zoomIn", "zoomOut"],
    cuts: ["black", "cross"],
    cutSeconds: 0.9,
    ramp: null,
    fadeIn: 0.8,
    fadeOut: 1,
    titles: [{ text: "The collection", style: "serif", size: "m", place: "bottom", color: "white", box: false, animIn: "blur", animOut: "blur", at: "start", seconds: 3 }],
  },
  {
    id: "social-punch",
    name: "Social punch",
    hint: "Upright 9:16, fast and loud",
    frame: "9:16",
    look: "punch",
    adjust: { brightness: 0, contrast: 0.08, saturation: 0.1 },
    amounts: { split: 0.25 },
    motions: ["pulse", "zoomIn", "shake", "zoomOut"],
    cuts: ["glitch", "zoom", "slideUp", "spin"],
    cutSeconds: 0.35,
    ramp: "hero",
    fadeIn: 0,
    fadeOut: 0.3,
    titles: [
      { text: "NEW DROP", style: "sans", size: "l", place: "middle", color: "amber", box: false, animIn: "pop", animOut: "zoom", at: "start", seconds: 1.8 },
      { text: "Link in bio", style: "sans", size: "s", place: "bottom", color: "white", box: true, animIn: "slideUp", animOut: "fade", at: "end", seconds: 2 },
    ],
  },
  {
    id: "golden-hour",
    name: "Golden hour",
    hint: "Warm light, soft glow",
    frame: null,
    look: "golden",
    adjust: NONE,
    amounts: { glow: 0.45, leak: 0.4, vignette: 0.25 },
    motions: ["panRight", "zoomIn", "panLeft"],
    cuts: ["blur", "cross"],
    cutSeconds: 0.8,
    ramp: "slowDown",
    fadeIn: 0.6,
    fadeOut: 0.8,
    titles: [{ text: "Made with care", style: "serif", size: "m", place: "bottom", color: "white", box: false, animIn: "fade", animOut: "fade", at: "end", seconds: 2.6 }],
  },
  {
    id: "retro-film",
    name: "Retro film",
    hint: "Grain, dust and a typed caption",
    frame: "4:5",
    look: "vintage",
    adjust: NONE,
    amounts: { grain: 0.6, dust: 0.5, vignette: 0.4 },
    motions: ["sway", "zoomIn"],
    cuts: ["white", "wipeLeft"],
    cutSeconds: 0.5,
    ramp: null,
    fadeIn: 0.5,
    fadeOut: 0.8,
    titles: [{ text: "Since day one", style: "serif", size: "m", place: "bottom", color: "amber", box: false, animIn: "type", animOut: "fade", at: "start", seconds: 3 }],
  },
  {
    id: "minimal",
    name: "Minimal",
    hint: "Plain cuts, one quiet line",
    frame: null,
    look: "matte",
    adjust: NONE,
    amounts: {},
    motions: ["none"],
    cuts: [null],
    cutSeconds: 0.5,
    ramp: "none",
    fadeIn: 0.3,
    fadeOut: 0.5,
    titles: [{ text: "Name \u00b7 detail", style: "sans", size: "s", place: "bottom", color: "white", box: true, animIn: "slideRight", animOut: "slideLeft", at: "start", seconds: 3 }],
  },
  {
    id: "cinematic",
    name: "Cinematic",
    hint: "Wide 16:9, bars, teal, slow moves",
    frame: "16:9",
    look: "teal",
    adjust: { brightness: -0.03, contrast: 0.06, saturation: -0.05 },
    amounts: { bars: 1, focus: 0.35, grain: 0.2 },
    motions: ["zoomIn", "panLeft", "zoomOut", "panRight"],
    cuts: ["blur", "black"],
    cutSeconds: 1,
    ramp: null,
    fadeIn: 1,
    fadeOut: 1.2,
    titles: [{ text: "A short film", style: "serif", size: "m", place: "middle", color: "white", box: false, animIn: "zoom", animOut: "fade", at: "start", seconds: 3 }],
  },
  {
    id: "sale-burst",
    name: "Sale burst",
    hint: "Square, bright, quick wipes",
    frame: "1:1",
    look: "neon",
    adjust: NONE,
    amounts: {},
    motions: ["pulse", "panUp", "zoomIn"],
    cuts: ["wipe", "bands", "star", "slideRight"],
    cutSeconds: 0.4,
    ramp: "surge",
    fadeIn: 0,
    fadeOut: 0.3,
    titles: [
      { text: "SALE", style: "sans", size: "l", place: "top", color: "rose", box: false, animIn: "pop", animOut: "pop", at: "start", seconds: 2 },
      { text: "This week only", style: "sans", size: "s", place: "bottom", color: "white", box: true, animIn: "type", animOut: "fade", at: "start", seconds: 2.6 },
    ],
  },
];
