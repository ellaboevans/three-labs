/**
 * The pictures the landing page shows: what each is, its pixel size (so the page reserves its box before it loads,
 * LANDING S1), and what to say about it. Every file is one `scripts/landing-capture.mjs` made from the studio
 * itself and listed in `public/landing/captures.json` (ASSETS.md "Landing page pictures"); a test checks that this
 * list and that manifest agree, so a re-capture cannot leave the page describing a stale file.
 */
export interface LandingPicture {
  /** The file in `public/landing/`. */
  file: string;
  width: number;
  height: number;
  /** What the picture shows, for someone who cannot see it (it is the whole description: the pictures carry no words). */
  alt: string;
}

export const PICTURES = {
  presetBottle: { file: "preset-bottle-noir.webp", width: 899, height: 1123, alt: "The Bottle preset: a glass bottle of amber liquid with a cream label and a gold cap, standing on a black turntable." },
  // the dial carries a maker's name by the owner's decision; only src/studio/products/credit.ts may name it (a test checks), so the alt text does not
  presetWatch: { file: "preset-watch-noir.webp", width: 899, height: 1123, alt: "The Watch preset: a gold wristwatch with a brown leather strap and a dark dial, standing on a black turntable." },
  presetJewellery: { file: "preset-jewellery-noir.webp", width: 899, height: 1123, alt: "The Jewellery preset: a gold ring with a single stone, standing upright on a black turntable." },
  roomNoir: { file: "room-noir.webp", width: 2560, height: 1440, alt: "Studio view in the Noir mood: a brick loft with windows showing a deep blue evening, softboxes on stands, and a bottle on a turntable against a black backdrop." },
  roomDaylight: { file: "room-daylight.webp", width: 2560, height: 1440, alt: "The same studio in the Daylight mood: bright windows, paler brick and a lighter floor, with the same lights and the bottle on its turntable." },
} as const satisfies Record<string, LandingPicture>;

export const pictureUrl = (p: LandingPicture) => `/landing/${p.file}`;
