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
