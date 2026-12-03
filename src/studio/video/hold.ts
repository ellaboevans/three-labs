/**
 * While a video is being recorded (ADR-014): read by per-frame code inside the canvas, written only
 * by the recorder's driver (`VideoDriver.tsx`). Plain module state, not React state: it changes
 * every frame and must not re-render anything.
 */
export const videoHold = {
  /** A recording owns the canvas: the turntable is set, not spun. */
  active: false,
  /** How far the turntable has turned since the recording began, radians. */
  turn: 0,
  /** The live turntable's angle, radians, as it spins (written by the turntable; read while the user's moves are recorded). */
  live: 0,
};
