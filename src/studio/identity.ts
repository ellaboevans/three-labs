/**
 * Studio identity (ADR-007). The only place the Ghana flag's colours are written down.
 *
 * There is no official hex specification for the flag; these are one reference's
 * values (a construction-sheet set), chosen by the project owner. To use a different
 * published set, change this file and nothing else.
 */
export const GHANA_FLAG = {
  red: "#CF0921",
  gold: "#FCD20F",
  green: "#006B3D",
  black: "#000000",
} as const;

/** Accessible description wherever the scene is described in the UI (ADR-007 §10). */
export const GHANA_FLAG_DESCRIPTION =
  "Flag of Ghana: red, gold and green horizontal stripes with a black star";

/**
 * The flag of the United States (ADR-008). The official colours are cloth standards
 * (Old Glory Red and Old Glory Blue), so every RGB value is a conversion. These are the
 * US Department of State's values from its 2017 design guide, as reported second-hand
 * (Wikimedia Commons; not read at the source). Change this object and nothing else.
 */
export const US_FLAG = {
  red: "#B31942",
  white: "#FFFFFF",
  blue: "#0A3161",
} as const;

export const US_FLAG_DESCRIPTION =
  "Flag of the United States: thirteen red and white horizontal stripes with fifty white stars on a blue field";

/** The studio's name, on the sign on the back wall. Chosen by the owner, 2026-11-28. */
export const STUDIO_SIGN = "SMALL GOD\u2019S STUDIO";
