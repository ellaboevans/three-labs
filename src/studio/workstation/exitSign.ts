/**
 * The exit sign over the side door (PHASES "Phase 9", ADR-012), as numbers: how big, how tall its
 * letters are, how thick their strokes, and the colours. Drawn from these, tested against them.
 *
 * What is stated, and what is not: exit-sign codes (NFPA 101, OSHA 29 CFR 1910.37) ask for letters
 * at least 6 in (152 mm) tall with a stroke of at least 3/4 in (19 mm); ISO 7010's exit sign is
 * white on safety green, with a luminance ratio of 5:1 to 15:1 between them and at least 2 cd/m²
 * on the green. The figures come from secondary sources and have not been checked against the
 * standards themselves, nor against Ghana's own rule (which was not researched).
 */
export const EXIT_SIGN = {
  w: 0.6,
  h: 0.24,
  depth: 0.07,
  /** Capital letter height and stroke width, metres. */
  letterH: 0.1524,
  stroke: 0.024,
  green: "#007a3d",
  white: "#ffffff",
  /** Pixels per metre in the face's texture. */
  pxPerM: 2400,
} as const;

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** Relative luminance of a "#rrggbb" colour (WCAG 2). */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * lin(((n >> 16) & 255) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255);
}
/** The white's luminance over the green's, the figure ISO 7010 gives a range for. */
export const exitLuminanceRatio = () => luminance(EXIT_SIGN.white) / luminance(EXIT_SIGN.green);
