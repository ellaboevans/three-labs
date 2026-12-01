/**
 * Where the gallery hangs and how big each frame is (PRD-006, ADR-013). Plain numbers and pure
 * functions, no three.js, so it is unit-tested (gallery.test.ts).
 *
 * The wall: the front wall (z = ROOM.z1), centred on the room's middle line, opposite the set. It
 * is the one long wall with nothing on it and clear floor in front; it is never behind a product
 * in Camera view (the shooting camera always looks away from it); and it is far from both flags,
 * so nothing is hung beside, over or in front of either (ADR-007 §8, ADR-008).
 *
 * Coordinates here are "wall coordinates": `u` runs along the wall from the viewer's left to the
 * viewer's right, with 0 at the gallery's centre; `y` is height above the floor; `d` is how far
 * something stands out from the brick. `toWorld` turns them into room coordinates.
 *
 * Light: the frames are not in the room's lightmap as surfaces of their own. Every part reads the
 * front wall's baked light at the spot it hangs over (`lightUv`), so a frame is lit exactly as the
 * brick behind it, in both moods, and hanging or removing a frame never needs a re-bake.
 */
import { ROOM } from "../shots";
import type { Vec3 } from "../lights";
import { GALLERY, type GalleryWork } from "./works";

/** The gallery's centre along the front wall (room x), and the height of the pictures' common centre line. */
export const GALLERY_AT = { x: 0, y: 1.6 } as const;
/** Clear brick between neighbouring frames. */
export const FRAME_GAP = 0.34;
/** The mat's visible width around the picture. */
export const MAT = 0.08;
/** The moulding: its face width, and how far the frame stands out from the wall. */
export const MOULD = { face: 0.032, depth: 0.035 } as const;
/** The picture and mat sit this far out from the wall, inside the moulding. */
export const FACE_D = 0.02;
/** The engraved plate under each frame: size, how far below the lowest frame edge its top is, and its stand-off. */
export const PLAQUE = { w: 0.32, h: 0.08, drop: 0.06, d: 0.004 } as const;
/**
 * The gallery's title plate, its name (`GALLERY_NAME`): a larger brass plate at the left end of
 * the line, where a visitor starts, on the pictures' centre line. Same 4:1 proportion as the
 * plaques, so it shares their texture's rows; `gap` is the brick between it and the first frame.
 */
export const TITLE_PLATE = { w: 0.48, h: 0.12, gap: 0.42, d: 0.004 } as const;

export interface FramePlace {
  id: string;
  /** Centre of the frame in wall coordinates. */
  u: number;
  y: number;
  /** The picture's own size on the wall. */
  pic: { w: number; h: number };
  /** The frame's outer size (picture, mat and moulding). */
  outer: { w: number; h: number };
  /** The plaque's centre. */
  plaque: { u: number; y: number };
}

const outerOf = (w: GalleryWork) => {
  const pw = (w.heightM * w.file.w) / w.file.h;
  const pad = 2 * (MAT + MOULD.face);
  return { pic: { w: pw, h: w.heightM }, outer: { w: pw + pad, h: w.heightM + pad } };
};

/**
 * The whole hang: the title plate, then the frames, left to right as a viewer facing the wall sees
 * them, in the order of `works`, the line as a whole centred on the wall. Nothing is hung when there
 * are no works (the title plate goes with them).
 */
export function hang(works: GalleryWork[] = GALLERY): { title: { u: number; y: number } | null; frames: FramePlace[] } {
  if (!works.length) return { title: null, frames: [] };
  const sizes = works.map(outerOf);
  const frames = sizes.reduce((s, z) => s + z.outer.w, 0) + FRAME_GAP * (works.length - 1);
  const total = TITLE_PLATE.w + TITLE_PLATE.gap + frames;
  const lowest = GALLERY_AT.y - Math.max(...sizes.map((z) => z.outer.h)) / 2;
  const plaqueY = lowest - PLAQUE.drop - PLAQUE.h / 2;
  const title = { u: -total / 2 + TITLE_PLATE.w / 2, y: GALLERY_AT.y };
  let left = -total / 2 + TITLE_PLATE.w + TITLE_PLATE.gap;
  return {
    title,
    frames: works.map((w, i) => {
      const z = sizes[i];
      const u = left + z.outer.w / 2;
      left += z.outer.w + FRAME_GAP;
      return { id: w.id, u, y: GALLERY_AT.y, pic: z.pic, outer: z.outer, plaque: { u, y: plaqueY } };
    }),
  };
}

/** The frames alone (see `hang`). */
export const framePlaces = (works: GalleryWork[] = GALLERY): FramePlace[] => hang(works).frames;
/** The title plate's centre, or null when nothing is hung. */
export const titlePlace = (works: GalleryWork[] = GALLERY) => hang(works).title;

/** The whole gallery's extent on the wall: the title plate, the frames and their plaques. */
export function galleryExtent(places: FramePlace[] = framePlaces(), title = places.length ? titlePlace() : null) {
  if (!places.length) return null;
  const t = title ? [title.u - TITLE_PLATE.w / 2] : [];
  return {
    u0: Math.min(...t, ...places.map((p) => p.u - Math.max(p.outer.w, PLAQUE.w) / 2)),
    u1: Math.max(...places.map((p) => p.u + Math.max(p.outer.w, PLAQUE.w) / 2)),
    y0: Math.min(...places.map((p) => p.plaque.y - PLAQUE.h / 2)),
    y1: Math.max(...places.map((p) => p.y + p.outer.h / 2)),
  };
}

/**
 * The gallery's group in the room: at the foot of the front wall, turned to face into the room.
 * A viewer facing the front wall has room +x on their left, so `u` runs toward −x.
 */
export const GALLERY_GROUP = { position: [GALLERY_AT.x, 0, ROOM.z1] as Vec3, yaw: Math.PI } as const;

/** Wall coordinates to room coordinates. */
export const toWorld = (u: number, y: number, d = 0): Vec3 => [GALLERY_AT.x - u, y, ROOM.z1 - d];

/**
 * The front wall's own texture coordinate (0..1 across the wall, 0..1 up it) under a point in wall
 * coordinates: the wall is a plane as wide as the room, turned half round, so its u runs from
 * room x1 (0) to x0 (1). `chartUv("wallFront", …)` turns this into the lightmap's coordinate.
 */
export const lightUv = (u: number, y: number): [number, number] => [(ROOM.x1 - toWorld(u, y)[0]) / (ROOM.x1 - ROOM.x0), y / ROOM.h];

