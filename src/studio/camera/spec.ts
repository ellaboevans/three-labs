/**
 * The camera on the tripod, in real metres (PHASES "Phase 9", ADR-012): a full-frame mirrorless
 * body with a 24-105 mm f/4 standard zoom, the usual studio pair for high-resolution tethered
 * product work. Plain numbers, so they are tested. The body's size is the maker's published
 * 138.5 × 97.5 × 88 mm (with a hump for the viewfinder in the 97.5); the lens is 83.5 mm across and
 * 107.3 mm long from its mount; the shape of everything else is read off pictures.
 *
 * Camera frame: the origin is the middle of the body, -z points where the lens points, +x is the
 * photographer's right (the grip side), +y is up.
 */
export const CAMERA = {
  body: { w: 0.1385, h: 0.0975, d: 0.088 },
  /** The main block under the viewfinder hump, and where its front is (the grip stands further forward). */
  core: { h: 0.08, d: 0.062, front: -0.018, bottom: -0.0488 },
  grip: { w: 0.04, front: -0.044 },
  lens: { diam: 0.0835, len: 0.1073, hoodLen: 0.052 },
  /** The weight of the body with its battery and a card, kilograms. */
  mass: 0.738,
} as const;

/**
 * The back of the body, in metres from the middle of the back plate (x to the photographer's right, y up): the
 * rear screen (3.2 inch, 3:2), and where the buttons, the big dial and the legends sit, read off a picture of
 * the back of a camera of this kind.
 */
export const CAMERA_LCD = { x: -0.0125, y: -0.003, w: 0.066, h: 0.044 } as const;

/** The side port the tether plugs into: on the left face (as the photographer sees it), low and toward the back. */
export const CAMERA_PORT_AT: [number, number, number] = [-CAMERA.body.w / 2 - 0.0008, -0.016, 0.012];

/** How far the lens's front reaches from the middle of the body, with its hood. */
export const LENS_REACH = -CAMERA.core.front + CAMERA.lens.len + CAMERA.lens.hoodLen;
