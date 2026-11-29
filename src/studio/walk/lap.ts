/**
 * The scripted lap of the room (PHASES "Phase 5": "no clipping in a scripted lap"). It walks the
 * whole room with the default setup and deliberately walks into one of each kind of thing: walls,
 * the cyc, props, light stands, softboxes, C-stands, the camera's tripod, the tether desk and the
 * lounge. Pure: the Node test drives it through the real walker, and in the browser the studio
 * plays it frame by frame (development only) so it can be watched, screenshotted and timed.
 */
import type { Walk } from "./walker";

export type LapStep =
  /** Walk to this point on the floor. */
  | { to: [number, number]; note?: string }
  /** Walk toward this point (inside something) for `s` seconds: it must stop the walker. */
  | { push: [number, number]; s: number; into: string };

export const LAP: LapStep[] = [
  // the front of the room, then into the front wall
  { to: [0, 11.6], note: "start" },
  { push: [0, 14], s: 1, into: "wall:front" },
  // the lounge: its plant and its sofa
  { to: [-4.8, 11.4] },
  { push: [-6.1, 11.0], s: 1, into: "lounge:plant" },
  { to: [-6.4, 8.9] },
  { push: [-8.2, 10.6], s: 1.2, into: "lounge:table" },
  // down the window wall, into a road case
  { to: [-10.4, 8.0] },
  { push: [-11.6, 7.0], s: 1, into: "roadcase" },
  { to: [-10.4, 1.0] },
  // the V-flats against the back wall
  { to: [-8.0, -0.6] },
  { push: [-8.0, -2.6], s: 1.2, into: "vflat" },
  // a C-stand with a black flag
  { to: [-7.0, 1.0] },
  { push: [-5.4, 1.4], s: 1, into: "cstand" },
  // onto the cyc: the chrome ball, then the cove
  { to: [-6.2, -0.3] },
  { to: [-3.9, 0.0] },
  { push: [-2.3, -0.9], s: 1, into: "props:ball" },
  { to: [-3.6, -0.6] },
  { push: [-3.6, -3], s: 1, into: "cyc:cove" },
  // the key light: its stand, then its softbox
  { to: [-4.2, 1.6] },
  { to: [-4.6, 3.6] },
  { push: [-3.1, 3.1], s: 1.2, into: "light0:stand" },
  // round the front of the set to the turntable, between the black cards
  { to: [-2.4, 5.0] },
  { to: [0, 3.6] },
  { push: [0, 0], s: 2, into: "turntable" },
  // the fill light's softbox, and the camera on its tripod
  { to: [0.4, 4.2] },
  { push: [2.8, 2.8], s: 1.2, into: "light1:softbox" },
  { to: [1.0, 6.4] },
  { push: [2.36, 5.3], s: 1, into: "camera:tripod" },
  // the tether desk (README: "walk to the tether desk")
  { to: [4.7, 6.2] },
  { to: [5.0, 3.0] },
  { push: [6.9, 3.0], s: 1.5, into: "tether:desk" },
  // round the front of the desk to the right side of the room, then back to the start
  { to: [6.0, 2.0] },
  { to: [8.2, 2.0] },
  { to: [9.8, 7.0] },
  { push: [13, 7.0], s: 1.6, into: "wall:right" },
  { to: [8.0, 11.4] },
  { to: [0, 11.6], note: "finish" },
];

export interface LapStatus {
  /** Index of the current step, or LAP.length when done. */
  step: number;
  done: boolean;
  /** A `to` the walker could not reach (no progress for 2 s), with where it got stuck. */
  stuck: { step: number; at: [number, number] } | null;
  /** For each `push`: what stopped it (the tag of the proxy it touched last), or null if nothing did. */
  stoppedBy: (string | null)[];
  /** Heading of travel, radians, three.js yaw convention (0 looks down -z). */
  heading: number;
  /** Where each `push` ended (pressed up against what stopped it), and the way it faced. */
  pushEnds: { x: number; z: number; heading: number }[];
}

/**
 * Plays the lap one frame at a time. `step(dt)` moves the walker and returns the status; it does
 * no allocation once made (RULES 22).
 */
export function createLapDriver(walk: Walk, steps: LapStep[] = LAP, speed = 1.4) {
  const st: LapStatus = { step: 0, done: false, stuck: null, stoppedBy: [], heading: Math.PI, pushEnds: [] };
  let t = 0;
  let best = Infinity;
  let sinceBest = 0;
  let hitInStep: string | null = null;

  const next = () => {
    st.step++;
    t = 0;
    best = Infinity;
    sinceBest = 0;
    hitInStep = null;
    if (st.step >= steps.length) st.done = true;
  };

  return {
    status: st,
    step(dt: number): LapStatus {
      if (st.done) return st;
      const s = steps[st.step];
      const target = "to" in s ? s.to : s.push;
      const dx = target[0] - walk.pos.x, dz = target[1] - walk.pos.z;
      const d = Math.hypot(dx, dz);
      if ("to" in s && d < 0.05) {
        next();
        return st;
      }
      const stepLen = Math.min(speed * dt, "to" in s ? d : Infinity);
      if (d > 1e-6) {
        st.heading = Math.atan2(-dx, -dz);
        walk.move((dx / d) * stepLen, (dz / d) * stepLen);
        hitInStep = walk.lastHit() ?? hitInStep;
      }
      t += dt;
      if ("push" in s) {
        if (t >= s.s) {
          st.stoppedBy.push(hitInStep);
          st.pushEnds.push({ x: walk.pos.x, z: walk.pos.z, heading: st.heading });
          next();
        }
        return st;
      }
      const left = Math.hypot(target[0] - walk.pos.x, target[1] - walk.pos.z);
      if (left < best - 1e-3) {
        best = left;
        sinceBest = 0;
      } else if ((sinceBest += dt) > 2) {
        st.stuck = { step: st.step, at: [walk.pos.x, walk.pos.z] };
        st.done = true;
      }
      return st;
    },
  };
}
