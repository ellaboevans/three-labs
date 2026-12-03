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
  heroBottle: { file: "hero-bottle-noir.webp", width: 1997, height: 1123, alt: "The Bottle, a glass bottle of amber liquid with a cream label and a gold cap, on a black turntable in the Noir studio, lit from the side." },
  presetBottle: { file: "preset-bottle-noir.webp", width: 899, height: 1123, alt: "The Bottle preset: a glass bottle of amber liquid with a cream label and a gold cap, standing on a black turntable." },
  // the dial carries a maker's name by the owner's decision; only src/studio/products/credit.ts may name it (a test checks), so the alt text does not
  presetWatch: { file: "preset-watch-noir.webp", width: 899, height: 1123, alt: "The Watch preset: a gold wristwatch with a brown leather strap and a dark dial, standing on a black turntable." },
  presetJewellery: { file: "preset-jewellery-noir.webp", width: 899, height: 1123, alt: "The Jewellery preset: a gold ring with a single stone, standing upright on a black turntable." },
  roomNoir: { file: "room-noir.webp", width: 2560, height: 1440, alt: "Studio view in the Noir mood: a brick loft with windows showing a deep blue evening, softboxes on stands, and a bottle on a turntable against a black backdrop." },
  roomDaylight: { file: "room-daylight.webp", width: 2560, height: 1440, alt: "The same studio in the Daylight mood: bright windows, paler brick and a lighter floor, with the same lights and the bottle on its turntable." },
  shotHero: { file: "shot-hero.webp", width: 1685, height: 1123, alt: "Hero 3/4: the bottle slightly off-axis and a touch above, with the glass sphere and a black cylinder soft behind it." },
  shotFront: { file: "shot-front.webp", width: 1685, height: 1123, alt: "Front: the bottle dead centre at label height, the clean packshot." },
  shotLow: { file: "shot-low.webp", width: 1685, height: 1123, alt: "Low hero: the camera near the floor looking up, so the bottle stands tall against the dark backdrop." },
  shotHigh: { file: "shot-high.webp", width: 1685, height: 1123, alt: "High 45 degrees: raised and angled down, showing the shoulder, the cap and the turntable's surface." },
  shotMacro: { file: "shot-macro.webp", width: 1685, height: 1123, alt: "Label macro: close in on the label, the letters sharp and the edges soft." },
  shotOverhead: { file: "shot-overhead.webp", width: 1685, height: 1123, alt: "Overhead: looking straight down at the gold cap on the round turntable, with four yellow corner marks." },
  clipPoster: { file: "turntable-bottle-noir-poster.webp", width: 1920, height: 1080, alt: "The first frame of the turntable clip: the bottle with its label facing the camera." },
  editor: { file: "editor-turntable.webp", width: 2560, height: 1440, alt: "The studio's video editor: a media library on the left, the preview in the middle with the bottle, properties on the right, and the turntable clip as thumbnails on a timeline below." },
} as const satisfies Record<string, LandingPicture>;

/** The turntable clip (6 s, 1920 x 1080, 30 fps, H.264, no sound): listed in `captures.json` like the pictures, and tested the same way. */
export const CLIP = { file: "turntable-bottle-noir.mp4", width: 1920, height: 1080, seconds: 6, fps: 30, audio: false, label: "A six-second turntable of the bottle, recorded by the studio. It has no sound." } as const;

export const pictureUrl = (p: LandingPicture) => `/landing/${p.file}`;
