/**
 * The photographer at work (PRD-004 stage C and R5, R6; ADR-005 §6 and §9, "Phase 7 as built"):
 * one directed action, "move a light", from the player's request to the change in the setup.
 *
 * - **The change is decided when it is asked for.** `moveTarget` turns "move the key light to the
 *   camera's left" into one `moveLight` command from the setup as it is then, with the same limits
 *   as dragging the light. The animation never decides anything about the document.
 * - **The photographer then does it**: walks to the stand (grid navigation, nav.ts), takes hold of
 *   it, carries it to the new place (drawn as a drag preview: not in the document yet), lets go and
 *   goes back to their place behind the camera. The command is applied when the light is let go:
 *   one undo step.
 * - **Skip applies the same command at once** and puts the photographer back in their place, so a
 *   skipped job and a watched one end in the same document (tested). Anything that would conflict
 *   with the light still being carried (a preset, another move of that light, undo, redo, a new
 *   setup) finishes the job the same way first, then happens as asked. Other changes go ahead
 *   around the work: they touch other parts of the document.
 * - **Reduced motion** (R6): the change applies at once and the photographer appears beside the
 *   light, holding it, then back in their place. No walking, ever.
 *
 * The photographer is not in the scene document. At rest they always stand in the same place for a
 * given document (behind the shooting camera), so the same document still draws the same picture
 * (RULES 29); when the camera moves they walk to the new place (or appear there when hidden or
 * with reduced motion). Everything runs on a fixed step, so a job plays out the same every time.
 */
import { LIGHT_IDS, LIMITS, lightCfg, type Command, type StudioDoc } from "../doc";
import { KEEP_OUT, panelDims, SUBJECT_Y, type BoxShape, type LightId, type Vec3 } from "../lights";
import { depthFor } from "../softboxGeo";
import { poseToPos } from "../shots";
import type { BeforeChange, StudioStore } from "../store";
import { dynamicProxies, staticProxies, type Proxy } from "../walk/proxies";
import { Body } from "./body";
import { buildField, clearance, planPath, type Field, type P2, type Path } from "./nav";

export type MoveDir = "left" | "right" | "closer" | "further";
type MoveLight = Extract<Command, { type: "moveLight" }>;

/** The simulation's fixed step, seconds. */
export const STEP = 1 / 120;
/** The photographer's clearance from everything, as the first-person walker's capsule. */
export const R_BODY = 0.3;
/** Metres per second: a brisk walk, the last steps to a stand, carrying a light, stepping back. */
export const SPEED = { walk: 1.4, approach: 0.7, carry: 0.75, back: 0.45 } as const;
const ACCEL = 1.4;
const TURN = 2.6; // rad/s
/** How far a request moves a light: round the subject (camera left or right), or toward or away from it. */
export const MOVE = { orbit: (15 * Math.PI) / 180, radial: 0.5 } as const;
/**
 * Where to stand at a light: between its rear leg and a front leg, `here` from the column; walking
 * up, first to `approach` (just outside the stand's collision proxy, 0.7 m, plus the body's 0.3 m).
 */
const STAND = { here: 0.5, approach: 1.02, gap: Math.PI / 3, back: 0.5 } as const;
/** The place at rest: this far behind the shooting camera, facing the subject. */
const BEHIND_CAMERA = 1.05;
/** Reduced motion: how long the photographer is shown holding the moved light. */
const HOLD = 1.0;
/**
 * After the setup changes, wait this long for it to settle (a slider being dragged) before finding
 * the place at rest again and re-planning a walk: planning costs a few milliseconds, not per event.
 */
const SETTLE_MS = 250;
const SUBJECT = { x: 0, y: SUBJECT_Y, z: 0 } as const;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/* ------------------------------------------------------------------ */
/* The request, decided once                                           */
/* ------------------------------------------------------------------ */

/**
 * The command a request makes, from the setup as it is: round the subject by 15° to the camera's
 * left or right, or 0.5 m toward or away from it; kept inside the room's range and outside the
 * subject's keep-out, exactly as a drag is. Null when the light cannot go any further that way.
 */
export function moveTarget(doc: StudioDoc, id: LightId, dir: MoveDir): MoveLight | null {
  const [x, , z] = doc.lights[id].pos;
  let nx = x, nz = z;
  const r = Math.hypot(x, z), a = Math.atan2(z, x);
  if (dir === "left" || dir === "right") {
    const [cx, , cz] = poseToPos(doc.camera.pose);
    const fn = Math.hypot(cx, cz) || 1;
    const fx = -cx / fn, fz = -cz / fn; // the camera looks at the subject
    const leftX = fz, leftZ = -fx; // the camera's left on the floor
    const towardLeft = -Math.sin(a) * leftX + Math.cos(a) * leftZ >= 0 ? 1 : -1; // does a larger angle go left?
    const d = (dir === "left" ? 1 : -1) * towardLeft * MOVE.orbit;
    nx = r * Math.cos(a + d);
    nz = r * Math.sin(a + d);
  } else {
    const nr = Math.max(0, dir === "closer" ? r - MOVE.radial : r + MOVE.radial);
    if (r > 1e-6) {
      nx = (x * nr) / r;
      nz = (z * nr) / r;
    } else nx = nr;
  }
  nx = clamp(nx, LIMITS.light.x[0], LIMITS.light.x[1]);
  nz = clamp(nz, LIMITS.light.z[0], LIMITS.light.z[1]);
  const rr = Math.hypot(nx, nz);
  if (rr < KEEP_OUT) {
    if (rr < 1e-3) {
      nx = KEEP_OUT;
      nz = 0;
    } else {
      nx *= KEEP_OUT / rr;
      nz *= KEEP_OUT / rr;
    }
  }
  nx = round3(nx);
  nz = round3(nz);
  if (Math.hypot(nx - x, nz - z) < 0.02) return null;
  return { type: "moveLight", id, x: nx, z: nz };
}

/* ------------------------------------------------------------------ */
/* The light's stand, as softbox.tsx draws it                          */
/* ------------------------------------------------------------------ */

export interface Stand {
  /** The column on the floor. */
  mx: number;
  mz: number;
  /** Direction of the rear leg (away from the subject), radians on the floor (x = cos, z = sin). */
  rear: number;
  /** Height of the grip on the column. */
  gripY: number;
}

/** How far behind the softbox's face the column stands (the softbox's depth and the monolight). */
export function standBack(shape: BoxShape, size: number): number {
  const [w, h] = panelDims(shape, size);
  return depthFor(w, h) + 0.22;
}

export function standOf(x: number, y: number, z: number, shape: BoxShape, size: number, out?: Stand): Stand {
  return standAt(x, y, z, standBack(shape, size), out);
}

/** The stand under a light at (x, y, z) whose column is `back` behind its face. */
export function standAt(x: number, y: number, z: number, back: number, out: Stand = { mx: 0, mz: 0, rear: 0, gripY: 0 }): Stand {
  const fx = -x, fy = SUBJECT_Y - y, fz = -z;
  const n = Math.hypot(fx, fy, fz) || 1;
  const top = Math.max(0.9, y - (fy / n) * back - 0.34);
  out.mx = x - (fx / n) * back;
  out.mz = z - (fz / n) * back;
  out.rear = Math.hypot(fx, fz) < 1e-6 ? -Math.PI / 2 : Math.atan2(-fz, -fx);
  out.gripY = clamp(top - 0.06, 0.8, 1.08);
  return out;
}

/** A point `dist` from the column, in the gap beside the rear leg on side `side`. */
export function besideStand(st: Stand, side: 1 | -1, dist: number, out: P2 = [0, 0]): P2 {
  const a = st.rear + side * STAND.gap;
  out[0] = st.mx + Math.cos(a) * dist;
  out[1] = st.mz + Math.sin(a) * dist;
  return out;
}

/* ------------------------------------------------------------------ */
/* Where the photographer is at rest                                   */
/* ------------------------------------------------------------------ */

export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

/** Room around everything in the setup, leaving out the light `skip` (the one being carried). */
export function setupField(d: StudioDoc, skip: LightId | null = null): Field {
  const lights = LIGHT_IDS.filter((id) => id !== skip).map((id) => lightCfg(id, d.lights[id]));
  const list: Proxy[] = [...staticProxies(), ...dynamicProxies({ lights, pose: d.camera.pose, cards: d.set.cards, props: d.set.props })];
  return buildField(list);
}

/**
 * The place at rest for a setup: just behind the shooting camera, facing the subject; if that is
 * not free (a light or a wall there), the free point nearest to it. A function of the document only.
 */
export function homeOf(d: StudioDoc, f: Field = setupField(d)): Spot {
  const [cx, , cz] = poseToPos(d.camera.pose);
  const n = Math.hypot(cx, cz);
  const ux = n > 1e-6 ? cx / n : 0, uz = n > 1e-6 ? cz / n : 1;
  const want: P2 = [cx + ux * BEHIND_CAMERA, cz + uz * BEHIND_CAMERA];
  let best: P2 = want;
  if (clearance(f, want[0], want[1]) < R_BODY + 0.05) {
    // rings of candidates around it, nearest first; deterministic order
    let found = false;
    for (let r = 0.1; r <= 3 && !found; r += 0.1)
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const p: P2 = [want[0] + Math.cos(a) * r, want[1] + Math.sin(a) * r];
        if (clearance(f, p[0], p[1]) >= R_BODY + 0.05) {
          best = p;
          found = true;
          break;
        }
      }
  }
  return { x: round3(best[0]), z: round3(best[1]), yaw: Math.atan2(SUBJECT.x - best[0], SUBJECT.z - best[1]) };
}

/* ------------------------------------------------------------------ */
/* Following a path                                                    */
/* ------------------------------------------------------------------ */

interface FollowOut {
  x: number;
  z: number;
  yaw: number;
  turning: boolean;
}

/** Moves along a polyline: turns on the spot first if it must, speeds up, slows for corners and the end. */
class Follower {
  private readonly pts: P2[];
  private readonly cum: number[];
  private readonly corner: number[];
  readonly total: number;
  s = 0;
  v: number;
  done = false;
  readonly out: FollowOut = { x: 0, z: 0, yaw: 0, turning: false };

  constructor(points: P2[], private readonly vmax: number, private readonly accel: number, private readonly opts: { turnFirst?: boolean; holdYaw?: number | null; v0?: number } = {}) {
    this.pts = points.length > 1 ? points : [points[0], points[0]];
    this.cum = [0];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.pts[i][0] - this.pts[i - 1][0], this.pts[i][1] - this.pts[i - 1][1]));
    this.total = this.cum[this.cum.length - 1];
    this.corner = this.pts.map((p, i) => {
      if (i === 0 || i === this.pts.length - 1) return vmax;
      const a = Math.atan2(p[0] - this.pts[i - 1][0], p[1] - this.pts[i - 1][1]);
      const b = Math.atan2(this.pts[i + 1][0] - p[0], this.pts[i + 1][1] - p[1]);
      return vmax * Math.max(0.3, 1 - Math.abs(wrap(b - a)) / 2.4);
    });
    this.v = opts.v0 ?? 0;
    if (this.total < 1e-4) this.done = true;
  }

  at(s: number, out: { x: number; z: number }) {
    const t = clamp(s, 0, this.total);
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < t) i++;
    const seg = this.cum[i] - this.cum[i - 1] || 1;
    const k = (t - this.cum[i - 1]) / seg;
    out.x = this.pts[i - 1][0] + (this.pts[i][0] - this.pts[i - 1][0]) * k;
    out.z = this.pts[i - 1][1] + (this.pts[i][1] - this.pts[i - 1][1]) * k;
    return out;
  }

  /** The way the path goes from here: toward a point a little ahead (rounds corners off). */
  heading(): number {
    const here = this.at(this.s, _h0), ahead = this.at(Math.min(this.total, this.s + 0.35), _h1);
    if (Math.hypot(ahead.x - here.x, ahead.z - here.z) < 0.02) {
      const n = this.pts.length;
      return Math.atan2(this.pts[n - 1][0] - this.pts[n - 2][0], this.pts[n - 1][1] - this.pts[n - 2][1]);
    }
    return Math.atan2(ahead.x - here.x, ahead.z - here.z);
  }

  step(dt: number, yaw: number): FollowOut {
    const o = this.out;
    const want = this.opts.holdYaw ?? this.heading();
    const err = wrap(want - yaw);
    const left = this.total - this.s;
    o.turning = false;
    if (!this.done && this.opts.turnFirst && this.v < 0.05 && Math.abs(err) > 0.5 && left > 0.05) {
      // turn on the spot before setting off
      o.yaw = yaw + clamp(err, -TURN * dt, TURN * dt);
      o.turning = true;
      this.at(this.s, o);
      return o;
    }
    if (!this.done) {
      let v = Math.min(this.vmax, this.v + this.accel * dt, Math.sqrt(2 * this.accel * Math.max(0, left)));
      for (let i = 1; i < this.cum.length - 1; i++) if (this.cum[i] > this.s) v = Math.min(v, Math.sqrt(this.corner[i] ** 2 + 2 * this.accel * (this.cum[i] - this.s)));
      v = Math.max(v, Math.min(0.05, left / dt));
      this.s += v * dt;
      this.v = v;
      if (this.total - this.s < 1e-4) {
        this.s = this.total;
        this.v = 0;
        this.done = true;
      }
    }
    o.yaw = yaw + clamp(err, -TURN * dt, TURN * dt);
    this.at(this.s, o);
    return o;
  }
}
const _h0 = { x: 0, z: 0 }, _h1 = { x: 0, z: 0 };
const _stand: Stand = { mx: 0, mz: 0, rear: 0, gripY: 0 };
const _here: P2 = [0, 0];

/* ------------------------------------------------------------------ */
/* The job                                                             */
/* ------------------------------------------------------------------ */

type Phase = "toLight" | "approach" | "face" | "reach" | "carryTurn" | "carry" | "release" | "stepBack" | "home" | "homeTurn" | "hold";

interface Move {
  cmd: MoveLight;
  id: LightId;
  label: string;
  /** The gap beside the rear leg the photographer uses. */
  side: 1 | -1;
  from: Vec3;
  to: Vec3;
  /** The stand where the light is, and where it is going; how far the column is behind the face. */
  st0: Stand;
  st1: Stand;
  back: number;
}

interface Job {
  /** The light being moved; null for a walk to the place at rest. */
  move: Move | null;
  phase: Phase;
  t: number;
  /** The command has not been applied yet. */
  pending: boolean;
  follower: Follower | null;
  /** Where the current walking leg is going (for re-planning), and the path it took. */
  goal: P2 | null;
  path: Path | null;
  /** When the job began (simulated seconds). */
  started: number;
}

export interface CrewStatus {
  /** A job is running (or the photographer is still settling): the canvas needs frames. */
  busy: boolean;
  /** The light that is being, or about to be, moved; its change is not in the document yet. */
  pending: LightId | null;
  /** A light is being carried: the reflections are rebuilt cheaply meanwhile (RULES 24). */
  carrying: boolean;
  /** What the photographer is doing, in words; null when at rest. */
  text: string | null;
}

const IDLE: CrewStatus = { busy: false, pending: null, carrying: false, text: null };

export class Photographer {
  readonly body = new Body();
  job: Job | null = null;
  /** Reduced motion: teleport, no walking (PRD-004 R6). */
  reduced = false;
  /** While the player walks in first person, they are the photographer: requests apply at once. */
  instant = false;
  /** Not drawn (Camera view): going to the place at rest is done at once. */
  hidden = false;
  /** Simulated seconds, steps taken and re-plans (tests, dev overlay). */
  clock = 0;
  ticks = 0;
  replans = 0;
  /** Seconds from each request to its change in the document (tests, dev overlay). */
  readonly timings: number[] = [];
  /** Bumped whenever the pose changes; the drawing copies the pose when it differs. */
  version = 0;

  private acc = 0;
  private self = false;
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** The room around everything for the setup as it is, kept until the setup changes. */
  private fieldCache: { key: string; f: Field } | null = null;
  private sceneKey = "";
  private home: Spot;
  /** The carried light's place, sent to the store as a drag preview once per frame. */
  private readonly preview: { id: LightId; x: number; z: number } = { id: "key", x: 0, z: 0 };
  private previewOn = false;
  private readonly sent = { x: NaN, z: NaN };
  private status: CrewStatus = IDLE;
  private readonly listeners = new Set<() => void>();
  private readonly wakers = new Set<() => void>();

  constructor(private readonly store: StudioStore) {
    this.home = homeOf(this.doc(), this.field());
    this.atHome();
  }

  /** Start listening to the store. Returns the way to stop. */
  attach(): () => void {
    let seen = this.doc();
    this.sceneKey = this.keyOf(seen);
    const off1 = this.store.onBeforeChange((w) => this.before(w));
    const off2 = this.store.subscribe(() => {
      const d = this.doc();
      if (d === seen) return; // a drag preview, not a change to the setup
      seen = d;
      const k = this.keyOf(d);
      if (k === this.sceneKey) return;
      this.sceneKey = k;
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => this.refresh(), SETTLE_MS);
    });
    return () => {
      off1();
      off2();
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
    };
  }

  /**
   * The setup changed and has settled: find the place at rest again (walking there if it moved and
   * nothing else is under way) and have a walk in progress plan again. Public so tests need not wait.
   */
  refresh() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const h = homeOf(this.doc(), this.field());
    const moved = h.x !== this.home.x || h.z !== this.home.z || h.yaw !== this.home.yaw;
    this.home = h;
    this.dirty = true;
    if (moved && !this.job) this.goHome();
  }

  /* ---------- for the UI ---------- */

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getStatus = () => this.status;
  /** Called when the photographer needs frames again (the canvas draws on demand, RULES 23). */
  onWake(fn: () => void) {
    this.wakers.add(fn);
    return () => {
      this.wakers.delete(fn);
    };
  }

  get busy(): boolean {
    return !!this.job || !this.body.settled;
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
  }
  setReduced(reduced: boolean) {
    this.reduced = reduced;
  }
  /** The player starts or stops walking in first person: a job under way is finished at once. */
  setInstant(instant: boolean) {
    this.instant = instant;
    if (instant) this.skip();
  }

  /** Where the photographer stands at rest for the current setup. */
  get rest(): Spot {
    return this.home;
  }

  /** Ask for a light to be moved. Returns a sentence when there is nothing to do, else null. */
  move(id: LightId, dir: MoveDir): string | null {
    // a job still under way is finished first, where the photographer stands
    if (this.job) this.settle();
    const doc = this.doc();
    const cmd = moveTarget(doc, id, dir);
    const label = `${lightCfg(id, doc.lights[id]).label.toLowerCase()} light`;
    if (!cmd) return `The ${label} cannot go any further that way.`;
    const l = doc.lights[id];
    const from: Vec3 = [l.pos[0], l.pos[1], l.pos[2]];
    const to: Vec3 = [cmd.x, l.pos[1], cmd.z];
    const mv: Move = { cmd, id, label, side: 1, from, to, st0: standOf(from[0], from[1], from[2], l.shape, l.size), st1: standOf(to[0], to[1], to[2], l.shape, l.size), back: standBack(l.shape, l.size) };
    const job: Job = { move: mv, phase: "toLight", t: 0, pending: true, follower: null, goal: null, path: null, started: this.clock };
    this.job = job;
    mv.side = this.chooseSide(mv, setupField(doc, id));
    if (this.instant) {
      this.commit(job);
      this.job = null;
      this.atHome();
    } else if (this.reduced) {
      // reduced motion: the change at once; the photographer appears beside the moved light, holding it
      this.commit(job);
      const [hx, hz] = besideStand(mv.st1, mv.side, STAND.here);
      this.body.teleport(hx, hz, Math.atan2(mv.st1.mx - hx, mv.st1.mz - hz));
      this.gripAt(mv.st1);
      this.body.fsm.snap("reach");
      this.body.solve();
      this.go(job, "hold");
    } else this.walkTo(job, besideStand(mv.st0, mv.side, STAND.approach), "toLight");
    this.update();
    this.wake();
    return null;
  }

  /** Skip: apply the change now (if it is still to come) and put the photographer back in their place. */
  skip() {
    const j = this.job;
    if (!j) return;
    if (j.pending) this.commit(j);
    this.job = null;
    this.atHome();
    this.update();
    this.wake();
  }

  /** Advance by `dt` seconds of real time, in fixed steps. Sends the carried light's place to the store once. */
  advance(dt: number) {
    if (!this.busy) return;
    this.version++;
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
      if (!this.busy) {
        this.acc = 0;
        break;
      }
    }
    const p = this.preview;
    if (this.previewOn && this.job?.pending && (this.sent.x !== p.x || this.sent.z !== p.z)) {
      this.sent.x = p.x;
      this.sent.z = p.z;
      this.self = true;
      try {
        this.store.setPreview(p.id, p.x, p.z);
      } finally {
        this.self = false;
      }
    }
    this.update();
  }

  /* ---------- the work ---------- */

  private doc(): StudioDoc {
    return this.store.get().history.present;
  }

  /** What in the setup the paths and the place at rest depend on: the lights, the camera, the cards and props. */
  private keyOf(d: StudioDoc): string {
    return JSON.stringify([LIGHT_IDS.map((id) => [d.lights[id].pos, d.lights[id].shape, d.lights[id].size]), d.camera.pose, d.set.cards, d.set.props]);
  }

  /** Stand in the place at rest, now. */
  private atHome() {
    this.body.gripOn = false;
    this.body.teleport(this.home.x, this.home.z, this.home.yaw);
    this.lookAtSubject();
  }

  /** The place at rest moved (the camera did): walk there, or appear there if no one would see the walk. */
  private goHome() {
    if (this.hidden || this.reduced || this.instant) {
      this.atHome();
      this.wake();
      return;
    }
    const job: Job = { move: null, phase: "home", t: 0, pending: false, follower: null, goal: null, path: null, started: this.clock };
    this.job = job;
    this.walkTo(job, [this.home.x, this.home.z], "home");
    this.update();
    this.wake();
  }

  /** Which gap beside the rear leg: one with room to stand in, then one that pushes rather than pulls, then the nearer. */
  private chooseSide(mv: Move, f: Field): 1 | -1 {
    const st = mv.st0;
    const dx = mv.to[0] - mv.from[0], dz = mv.to[2] - mv.from[2];
    const n = Math.hypot(dx, dz) || 1;
    const score = (side: 1 | -1) => {
      const a = st.rear + side * STAND.gap;
      const here = besideStand(st, side, STAND.here), app = besideStand(st, side, STAND.approach);
      const room = (clearance(f, here[0], here[1]) >= 0.2 ? 0 : 10) + (clearance(f, app[0], app[1]) >= R_BODY ? 0 : 5);
      const push = (Math.cos(a) * dx + Math.sin(a) * dz) / n; // negative: behind the light as it moves
      const near = Math.hypot(app[0] - this.body.x, app[1] - this.body.z) / 20;
      return room + push + near;
    };
    return score(1) <= score(-1) ? 1 : -1;
  }

  /** The room around everything now (built once per setup: a few milliseconds). */
  private field(): Field {
    const d = this.doc();
    const key = this.keyOf(d);
    if (this.fieldCache?.key !== key) this.fieldCache = { key, f: setupField(d) };
    return this.fieldCache.f;
  }

  private walkTo(job: Job, goal: P2, phase: Phase, v0 = 0) {
    const path = planPath(this.field(), [this.body.x, this.body.z], goal, R_BODY);
    job.path = path;
    job.goal = goal;
    job.follower = new Follower(path.points, SPEED.walk, ACCEL, { turnFirst: true, v0 });
    this.go(job, phase);
  }

  private go(job: Job, phase: Phase) {
    job.phase = phase;
    job.t = 0;
  }

  private gripAt(st: Stand) {
    const b = this.body;
    b.grip.set(st.mx, st.gripY, st.mz);
    // the hand on the column's side: is it to the photographer's left (+x in their frame)?
    const lx = (st.mx - b.x) * Math.cos(b.yaw) - (st.mz - b.z) * Math.sin(b.yaw);
    b.gripSide = lx >= 0 ? 1 : -1;
    b.gripOn = true;
    b.look.set(st.mx, st.gripY + 0.1, st.mz);
    b.lookOn = true;
  }

  private lookAtSubject() {
    this.body.look.set(SUBJECT.x, SUBJECT.y, SUBJECT.z);
    this.body.lookOn = true;
  }

  /** Apply the job's command, exactly: the same reducer a drag ends with. */
  private commit(job: Job) {
    const mv = job.move;
    if (!mv || !job.pending) return;
    this.selfCall(() => {
      this.store.setPreview(mv.id, mv.cmd.x, mv.cmd.z);
      this.store.commitPreview(mv.id);
    });
    job.pending = false;
    this.timings.push(this.clock - job.started);
    this.previewOn = false;
    this.sent.x = this.sent.z = NaN;
  }

  /** Finish a job where it stands (a new request came): apply it if pending, let go, stay put. */
  private settle() {
    const j = this.job;
    if (!j) return;
    if (j.pending) this.commit(j);
    this.job = null;
    if (this.body.fsm.state === "reach" || this.body.fsm.state === "carry") this.body.fsm.go("release");
    this.body.gripOn = false;
  }

  private selfCall(fn: () => void) {
    this.self = true;
    try {
      fn();
    } finally {
      this.self = false;
    }
  }

  /** A change is about to be made by someone else: finish first if it conflicts with the light in hand. */
  private before(w: BeforeChange) {
    const j = this.job;
    if (this.self || !j || !j.pending || !j.move) return;
    let conflict: boolean;
    if (w.kind === "preview") conflict = w.id === j.move.id;
    else if (w.kind === "command") conflict = w.cmd.type === "applyPreset" || (w.cmd.type === "moveLight" && w.cmd.id === j.move.id);
    else conflict = true; // undo, redo, a whole new setup
    if (conflict) this.skip();
  }

  /** The state machine follows what the legs are doing while walking. */
  private gait(turning: boolean) {
    const b = this.body;
    if (turning) b.fsm.go("turn");
    else if (b.speed > 0.08) b.fsm.go("walk");
    else b.fsm.go("idle");
  }

  private tick(dt: number) {
    this.ticks++;
    this.clock += dt;
    const b = this.body;
    const j = this.job;
    if (!j) {
      b.fsm.go("idle");
      b.tick(dt, b.x, b.z, b.yaw);
      return;
    }
    j.t += dt;
    // the setup changed under a walk: plan again from here (to the new place at rest, if going there)
    if (this.dirty && (j.phase === "toLight" || j.phase === "home") && j.goal && j.follower) {
      this.dirty = false;
      this.replans++;
      this.walkTo(j, j.phase === "home" ? [this.home.x, this.home.z] : j.goal, j.phase, j.follower.v);
    }
    const mv = j.move;
    switch (j.phase) {
      case "toLight":
      case "home": {
        const o = j.follower!.step(dt, b.yaw);
        b.tick(dt, o.x, o.z, o.yaw);
        this.gait(o.turning);
        if (mv && j.phase === "toLight") b.look.set(mv.st0.mx, mv.st0.gripY + 0.2, mv.st0.mz);
        if (j.follower!.done) {
          if (j.phase === "home" || !mv) {
            this.lookAtSubject();
            this.go(j, "homeTurn");
          } else {
            const here = besideStand(mv.st0, mv.side, STAND.here);
            j.follower = new Follower([[b.x, b.z], here], SPEED.approach, ACCEL, { turnFirst: true });
            this.go(j, "approach");
          }
        }
        break;
      }
      case "approach": {
        const o = j.follower!.step(dt, b.yaw);
        b.tick(dt, o.x, o.z, o.yaw);
        this.gait(o.turning);
        if (j.follower!.done) this.go(j, "face");
        break;
      }
      case "face": {
        const st = mv!.st0;
        const err = wrap(Math.atan2(st.mx - b.x, st.mz - b.z) - b.yaw);
        b.tick(dt, b.x, b.z, b.yaw + clamp(err, -TURN * dt, TURN * dt));
        this.gait(Math.abs(err) > 0.02);
        if (Math.abs(err) <= 0.02) {
          this.gripAt(st);
          b.fsm.go("idle");
          b.fsm.go("reach");
          this.go(j, "reach");
        }
        break;
      }
      case "reach": {
        b.tick(dt, b.x, b.z, b.yaw);
        if (b.fsm.settled) {
          // the light's path: straight; the photographer walks it beside the stand
          j.follower = new Follower([[mv!.from[0], mv!.from[2]], [mv!.to[0], mv!.to[2]]], SPEED.carry, 0.9, {});
          this.go(j, "carryTurn");
        }
        break;
      }
      case "carryTurn": {
        // face the way the light will go, still holding it
        const err = wrap(j.follower!.heading() - b.yaw);
        const turn = Math.abs(err) > 0.6;
        b.tick(dt, b.x, b.z, turn ? b.yaw + clamp(err, -TURN * 0.8 * dt, TURN * 0.8 * dt) : b.yaw);
        if (!turn || Math.abs(err) < 0.3) {
          b.fsm.go("carry");
          this.go(j, "carry");
        }
        break;
      }
      case "carry": {
        const f = j.follower!;
        const o = f.step(dt, b.yaw);
        const st = standAt(o.x, mv!.from[1], o.z, mv!.back, _stand);
        const here = besideStand(st, mv!.side, STAND.here, _here);
        b.tick(dt, here[0], here[1], o.yaw);
        b.grip.set(st.mx, st.gripY, st.mz);
        b.look.set(mv!.to[0], 1.1, mv!.to[2]);
        this.preview.id = mv!.id;
        this.preview.x = o.x;
        this.preview.z = o.z;
        this.previewOn = true;
        if (f.done) {
          this.commit(j);
          b.fsm.go("release");
          this.go(j, "release");
        }
        break;
      }
      case "release": {
        b.tick(dt, b.x, b.z, b.yaw);
        if (b.fsm.settled) {
          b.gripOn = false;
          const a = mv!.st1.rear + mv!.side * STAND.gap;
          j.follower = new Follower([[b.x, b.z], [b.x + Math.cos(a) * STAND.back, b.z + Math.sin(a) * STAND.back]], SPEED.back, ACCEL, { holdYaw: b.yaw });
          this.go(j, "stepBack");
        }
        break;
      }
      case "stepBack": {
        const o = j.follower!.step(dt, b.yaw);
        b.tick(dt, o.x, o.z, o.yaw);
        this.gait(false);
        if (j.follower!.done) {
          this.lookAtSubject();
          this.walkTo(j, [this.home.x, this.home.z], "home");
        }
        break;
      }
      case "homeTurn": {
        const err = wrap(this.home.yaw - b.yaw);
        b.tick(dt, b.x, b.z, b.yaw + clamp(err, -TURN * dt, TURN * dt));
        this.gait(Math.abs(err) > 0.01);
        if (Math.abs(err) <= 0.01) {
          b.fsm.go("idle");
          this.job = null;
        }
        break;
      }
      case "hold": {
        b.tick(dt, b.x, b.z, b.yaw);
        if (j.t >= HOLD) {
          this.job = null;
          this.atHome();
        }
        break;
      }
    }
  }

  private wake() {
    this.version++;
    this.wakers.forEach((fn) => fn());
  }

  /** Tell the UI when what it shows changes (not every step). */
  private update() {
    const j = this.job, mv = j?.move;
    let text: string | null = null;
    if (j) {
      if (!mv) text = "Going to the camera";
      else if (j.phase === "toLight" || j.phase === "approach" || j.phase === "face") text = `Walking to the ${mv.label}`;
      else if (j.phase === "reach" || j.phase === "carryTurn" || j.phase === "carry") text = `Moving the ${mv.label}`;
      else if (j.phase === "hold") text = `Moved the ${mv.label}`;
      else text = "Back to the camera";
    }
    const busy = this.busy, pending = j?.pending && mv ? mv.id : null;
    const carrying = !!j && j.pending && (j.phase === "carry" || j.phase === "carryTurn");
    const s = this.status;
    if (s.busy === busy && s.pending === pending && s.carrying === carrying && s.text === text) return;
    this.status = busy || text ? { busy, pending, carrying, text } : IDLE;
    this.listeners.forEach((fn) => fn());
  }
}
