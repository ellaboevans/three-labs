/**
 * The photographer's motion (PRD-004 R2, R3; ADR-005 §3 and §5, "Phase 7 as built"): where the feet
 * go, and the bone rotations that put the body over them.
 *
 * - **Feet are planted, then stepped.** A footstep planner keeps each foot fixed on the floor until
 *   it is due to step, then swings it to where the body will be when it lands. A planted foot's
 *   ball never moves (its heel may lift, turning about the ball), so a foot cannot slide whatever
 *   the body does: walk, curve, stop, turn on the spot. Tested on the solved skeleton (crew.test.ts).
 * - **Two-bone IK** puts the legs on the feet, the gripping hand on the light stand; the pelvis
 *   drops as far as the legs need to reach. Look-at turns the neck and head.
 * - **The upper body follows the state machine** (fsm.ts): arm swing, grip, look and lean are
 *   layers it crossfades.
 *
 * Plain maths on three.js vectors, no React, no rendering: the director drives it with a fixed
 * step, so it runs the same in the browser and in the Node tests. Nothing is allocated per step
 * (RULES 22).
 */
import { Matrix4, Quaternion, Vector3 } from "three";
import { Fsm } from "./fsm";
import { ANKLE_Y, B, BALL, BONES, FOREARM, HIP_X, HIP_Y, SHIN, THIGH, UPPER_ARM } from "./rig";

/** Each foot's ball this far either side of the body's line, metres. */
export const STANCE_W = 0.1;
/** The shortest time both feet are down between steps, seconds. */
const DS_MIN = 0.05;
/** How far the heel lifts at toe-off, radians. */
const HEEL_MAX = 0.7;
/** The most a leg may stretch (a straight knee looks locked). */
const REACH = 0.985 * (THIGH + SHIN);
/** The longest a foot may travel in one swing: a stride (about 1.25 m at a brisk walk). */
const MAX_STEP = 1.45;
const REST_HIPS = 0.915;
const WALK_HIPS = 0.905;

interface Swing {
  fx: number;
  fz: number;
  fyaw: number;
  tx: number;
  tz: number;
  tyaw: number;
  t: number;
  T: number;
  pitch0: number;
  lift: number;
  /** How far ahead of the body's line the foot lands, in seconds of the body's motion. */
  lead: number;
}
const newSwing = (): Swing => ({ fx: 0, fz: 0, fyaw: 0, tx: 0, tz: 0, tyaw: 0, t: 0, T: 1, pitch0: 0, lift: 0, lead: 0 });

/** A foot on the floor: its ball (the toe joint) in the room, its heading and heel lift. */
export interface Foot {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  swing: Swing | null;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

// scratch, shared (the body is only ever stepped from one place at a time)
const _a = new Vector3(), _b = new Vector3(), _u = new Vector3(), _v = new Vector3(), _w = new Vector3();
const _p = new Vector3(), _t = new Vector3(), _H = new Vector3(), _A = new Vector3(), _pole = new Vector3();
const _q = new Quaternion(), _q2 = new Quaternion(), _q3 = new Quaternion(), _qi = new Quaternion();
const _qThigh = new Quaternion(), _qShin = new Quaternion(), _qFoot = new Quaternion();
const _qUp = new Quaternion(), _qFore = new Quaternion();
const _m = new Matrix4();
const _x = new Vector3(), _y = new Vector3(), _z = new Vector3();
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

/** A rotation whose +y is `y` and whose +z is as near to `zHint` as it can be. */
function basis(y: Vector3, zHint: Vector3, out: Quaternion): Quaternion {
  _y.copy(y).normalize();
  _z.copy(zHint).addScaledVector(_y, -zHint.dot(_y));
  if (_z.lengthSq() < 1e-8) _z.copy(Math.abs(_y.z) < 0.9 ? Z : X).addScaledVector(_y, -(Math.abs(_y.z) < 0.9 ? _y.z : _y.x));
  _z.normalize();
  _x.crossVectors(_y, _z);
  _m.makeBasis(_x, _y, _z);
  return out.setFromRotationMatrix(_m);
}

/**
 * Two-bone IK: from joint `A` toward target `T` with bone lengths l1 and l2, bending toward `pole`.
 * Writes the two bones' directions (`a`, `b`) and the bend direction (`u`). A target out of reach
 * is clamped to the reach.
 */
export function twoBone(A: Vector3, T: Vector3, l1: number, l2: number, pole: Vector3, a: Vector3, b: Vector3, u: Vector3) {
  _v.subVectors(T, A);
  const len = _v.length() || 1e-6;
  const d = clamp(len, Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  _v.multiplyScalar(1 / len); // direction
  u.copy(pole).addScaledVector(_v, -pole.dot(_v));
  if (u.lengthSq() < 1e-8) u.set(0, 0, 1).addScaledVector(_v, -_v.z);
  u.normalize();
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  a.copy(_v).multiplyScalar(cosA).addScaledVector(u, sinA); // upper bone
  // lower bone: from the middle joint to the (clamped) end
  _w.copy(A).addScaledVector(_v, d).sub(_p.copy(A).addScaledVector(a, l1));
  b.copy(_w).divideScalar(l2);
}

/** World offset of (lx, lz) in a frame turned by `yaw` (the character faces +z, its left is +x). */
const rx = (yaw: number, lx: number, lz: number) => lx * Math.cos(yaw) + lz * Math.sin(yaw);
const rz = (yaw: number, lx: number, lz: number) => -lx * Math.sin(yaw) + lz * Math.cos(yaw);

export class Body {
  /** The root: on the floor under the pelvis, facing `yaw` (forward is (sin yaw, cos yaw)). */
  x = 0;
  z = 0;
  yaw = 0;
  vx = 0;
  vz = 0;
  yawRate = 0;
  time = 0;
  /** 0: left foot, 1: right foot. */
  readonly feet: [Foot, Foot] = [
    { x: 0, z: 0, yaw: 0, pitch: 0, swing: null },
    { x: 0, z: 0, yaw: 0, pitch: 0, swing: null },
  ];
  readonly fsm = new Fsm();
  /** Where the gripping hand goes (room space) when `gripOn`; which hand: 1 left, -1 right. */
  readonly grip = new Vector3();
  gripOn = false;
  gripSide: 1 | -1 = 1;
  /** What the head turns to (room space) when `lookOn`. */
  readonly look = new Vector3();
  lookOn = false;
  /** Steps taken, for the tests and the dev overlay. */
  steps = 0;

  /** Each bone's local rotation, and the hips bone's position: what is drawn. */
  readonly q: Quaternion[] = BONES.map(() => new Quaternion());
  readonly hips = new Vector3(0, HIP_Y, 0);
  /** Each bone in the character's own space (forward kinematics of `q`). */
  readonly wq: Quaternion[] = BONES.map(() => new Quaternion());
  readonly wp: Vector3[] = BONES.map(() => new Vector3());

  private readonly swings: [Swing, Swing] = [newSwing(), newSwing()];
  private last = 1;
  private landed = 0;
  private hipsY = REST_HIPS;
  private sway = 0;
  private twist = 0;

  /** Put the body somewhere at once, standing at rest. */
  teleport(x: number, z: number, yaw: number) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.vx = this.vz = this.yawRate = 0;
    for (let k = 0; k < 2; k++) {
      const i = k as 0 | 1;
      const s = i === 0 ? 1 : -1;
      const f = this.feet[i];
      f.x = x + rx(yaw, s * STANCE_W, BALL.z);
      f.z = z + rz(yaw, s * STANCE_W, BALL.z);
      f.yaw = yaw;
      f.pitch = 0;
      f.swing = null;
    }
    this.hipsY = REST_HIPS;
    this.sway = this.twist = 0;
    this.landed = this.time;
    this.fsm.snap("idle");
    this.solve();
  }

  /** Move the root to (x, z, yaw) over `dt` seconds, step the feet, and solve the pose. */
  tick(dt: number, x: number, z: number, yaw: number) {
    const a = Math.min(1, dt * 14);
    this.vx += ((x - this.x) / dt - this.vx) * a;
    this.vz += ((z - this.z) / dt - this.vz) * a;
    this.yawRate += (wrap(yaw - this.yaw) / dt - this.yawRate) * a;
    this.x = x;
    this.z = z;
    this.yaw = wrap(yaw);
    this.time += dt;
    this.fsm.update(dt);
    this.stepFeet(dt);
    this.relax(dt);
    this.solve();
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }
  get moving() {
    return this.speed > 0.06 || Math.abs(this.yawRate) > 0.35;
  }

  /** Nothing left to settle: the canvas may stop drawing (RULES 23). */
  get settled(): boolean {
    if (this.feet[0].swing || this.feet[1].swing || !this.fsm.settled) return false;
    if (this.speed > 0.01 || Math.abs(this.yawRate) > 0.01) return false;
    if (Math.abs(this.feet[0].pitch) > 0.005 || Math.abs(this.feet[1].pitch) > 0.005) return false;
    if (Math.abs(this.hipsY - REST_HIPS) > 0.002 || Math.abs(this.sway) > 0.002 || Math.abs(this.twist) > 0.002) return false;
    return !this.due(0, false) && !this.due(1, false);
  }

  /** How far a foot is from where it would stand now (position, heading). */
  private error(i: 0 | 1): [number, number] {
    const f = this.feet[i];
    const s = i === 0 ? 1 : -1;
    const ix = this.x + rx(this.yaw, s * STANCE_W, BALL.z), iz = this.z + rz(this.yaw, s * STANCE_W, BALL.z);
    return [Math.hypot(f.x - ix, f.z - iz), Math.abs(wrap(f.yaw - this.yaw))];
  }

  private due(i: 0 | 1, moving: boolean): boolean {
    const [ep, ey] = this.error(i);
    return ep > (moving ? 0.07 : 0.035) || ey > (moving ? 0.22 : 0.15);
  }

  private stepFeet(dt: number) {
    const moving = this.moving;
    let swinging = false;
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k];
      const w = f.swing;
      if (!w) continue;
      w.t += dt;
      if (w.t < w.T) this.aim(k as 0 | 1);
      if (w.t >= w.T) {
        f.x = w.tx;
        f.z = w.tz;
        f.yaw = w.tyaw;
        f.pitch = 0;
        f.swing = null;
        this.landed = this.time;
      } else swinging = true;
    }
    // planted heels lift as the body passes over them, turning about the ball
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k];
      if (f.swing) continue;
      const behind = -((f.x - this.x) * fx + (f.z - this.z) * fz);
      const target = moving ? HEEL_MAX * clamp((behind - 0.1) / 0.25, 0, 1) : 0;
      f.pitch += (target - f.pitch) * Math.min(1, dt * 12);
      if (Math.abs(f.pitch) < 1e-4) f.pitch = 0;
    }
    if (swinging || this.time - this.landed < DS_MIN) return;
    const cand = (1 - this.last) as 0 | 1;
    if (this.due(cand, moving)) this.start(cand);
    else if (!moving && this.due(this.last as 0 | 1, false)) this.start(this.last as 0 | 1);
  }

  private start(i: 0 | 1) {
    const f = this.feet[i];
    const speed = this.speed;
    const walking = speed > 0.06;
    const w = this.swings[i];
    w.fx = f.x;
    w.fz = f.z;
    w.fyaw = f.yaw;
    w.t = 0;
    w.T = walking ? clamp(0.6 - 0.13 * speed, 0.4, 0.6) : 0.34;
    w.pitch0 = f.pitch;
    w.lift = walking ? 0.05 + 0.05 * Math.min(1, speed / 1.2) : 0.035;
    w.lead = walking ? (w.T + DS_MIN) * 0.5 : 0;
    f.swing = w;
    this.aim(i);
    this.last = i;
    this.steps++;
  }

  /**
   * Where a swinging foot will land: where the body will be then, plus the lead. Aimed again on
   * every step from the body's motion now, so a foot lifted as the body slows for a corner still
   * lands ahead of it as it speeds up again. Only the foot in the air moves; planted feet never do.
   */
  private aim(i: 0 | 1) {
    const f = this.feet[i];
    const w = f.swing!;
    const s = i === 0 ? 1 : -1;
    const rem = Math.max(0, w.T - w.t);
    const lx = this.x + this.vx * rem, lz = this.z + this.vz * rem;
    const lyaw = wrap(this.yaw + this.yawRate * rem * 0.8);
    let tx = lx + rx(lyaw, s * STANCE_W, BALL.z) + this.vx * w.lead;
    let tz = lz + rz(lyaw, s * STANCE_W, BALL.z) + this.vz * w.lead;
    // keep each foot on its own side of the body
    const side = (tx - lx) * Math.cos(lyaw) - (tz - lz) * Math.sin(lyaw);
    if (s * side < 0.05) {
      const push = (0.05 - s * side) * s;
      tx += push * Math.cos(lyaw);
      tz -= push * Math.sin(lyaw);
    }
    const d = Math.hypot(tx - w.fx, tz - w.fz);
    if (d > MAX_STEP) {
      tx = w.fx + ((tx - w.fx) * MAX_STEP) / d;
      tz = w.fz + ((tz - w.fz) * MAX_STEP) / d;
    }
    w.tx = tx;
    w.tz = tz;
    w.tyaw = lyaw;
  }

  /** Where a foot is now, in the character's space: its ball, heading (relative) and heel lift. */
  private footPose(i: 0 | 1, ball: Vector3): FootAngles {
    const f = this.feet[i];
    let wx = f.x, wz = f.z, wy = BALL.y, yaw = f.yaw, pitch = f.pitch;
    const w = f.swing;
    if (w) {
      const u = clamp(w.t / w.T, 0, 1), k = smooth(u);
      wx = w.fx + (w.tx - w.fx) * k;
      wz = w.fz + (w.tz - w.fz) * k;
      wy = BALL.y + w.lift * Math.sin(Math.PI * u);
      yaw = w.fyaw + wrap(w.tyaw - w.fyaw) * k;
      pitch = w.pitch0 * Math.max(0, 1 - u / 0.45);
    }
    const dx = wx - this.x, dz = wz - this.z;
    ball.set(dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw), wy, dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw));
    const out = FP[i];
    out.yaw = wrap(yaw - this.yaw);
    out.pitch = pitch;
    return out;
  }

  /** Ankle position (character space) and the foot's rotation, from its ball, heading and lift. */
  private ankleOf(ball: Vector3, yaw: number, pitch: number, ankle: Vector3, rot: Quaternion) {
    rot.setFromAxisAngle(Y, yaw).multiply(_q3.setFromAxisAngle(X, pitch));
    ankle.set(0, ANKLE_Y - BALL.y, -BALL.z).applyQuaternion(rot).add(ball);
  }

  private relax(dt: number) {
    // pelvis twist with the stride, sway over the supporting foot: smoothed, never jumping
    const L = this.footPose(0, _a), R = this.footPose(1, _b);
    this.ankleOf(_a, L.yaw, L.pitch, _u, _q);
    this.ankleOf(_b, R.yaw, R.pitch, _w, _q);
    const moving = this.moving;
    const twistT = moving ? clamp(-0.25 * (_u.z - _w.z), -0.16, 0.16) : 0;
    const support = this.feet[0].swing ? _w.x : this.feet[1].swing ? _u.x : (_u.x + _w.x) / 2;
    const swayT = moving ? clamp(0.3 * support, -0.025, 0.025) : 0;
    this.twist += (twistT - this.twist) * Math.min(1, dt * 10);
    this.sway += (swayT - this.sway) * Math.min(1, dt * 6);
    const base = moving ? WALK_HIPS : REST_HIPS;
    this.hipsY += (base - this.hipsY) * Math.min(1, dt * 8);
    if (Math.abs(this.twist) < 1e-4) this.twist = 0;
    if (Math.abs(this.sway) < 1e-4) this.sway = 0;
    if (Math.abs(this.hipsY - REST_HIPS) < 1e-4 && !moving) this.hipsY = REST_HIPS;
  }

  /** The bone rotations for the current feet, layers and targets. */
  solve() {
    const L = this.fsm.layers();
    const { q, wq, wp } = this;
    // feet first: the pelvis must be low enough for both legs to reach them
    const fl = this.footPose(0, _a), fr = this.footPose(1, _b);
    this.ankleOf(_a, fl.yaw, fl.pitch, ANK[0], FQ[0]);
    this.ankleOf(_b, fr.yaw, fr.pitch, ANK[1], FQ[1]);
    const cT = Math.cos(this.twist), sT = Math.sin(this.twist);
    let top = this.hipsY;
    for (let k = 0; k < 2; k++) {
      const i = k as 0 | 1;
      const s = i === 0 ? 1 : -1;
      const hx = this.sway + s * HIP_X * cT, hz = -s * HIP_X * sT;
      const dh = Math.hypot(ANK[i].x - hx, ANK[i].z - hz);
      top = Math.min(top, ANK[i].y + Math.sqrt(Math.max(0, REACH * REACH - dh * dh)));
    }
    this.hipsY = top;
    this.hips.set(this.sway, this.hipsY, 0);

    // hips
    q[B.root].identity();
    wq[B.root].identity();
    wp[B.root].set(0, 0, 0);
    q[B.hips].setFromAxisAngle(Y, this.twist);
    wq[B.hips].copy(q[B.hips]);
    wp[B.hips].copy(this.hips);

    // legs
    for (let k = 0; k < 2; k++) {
      const i = k as 0 | 1;
      const s = i === 0 ? 1 : -1;
      const th = s > 0 ? B.thighL : B.thighR, sh = s > 0 ? B.shinL : B.shinR, ft = s > 0 ? B.footL : B.footR, to = s > 0 ? B.toeL : B.toeR;
      _H.set(s * HIP_X, 0, 0).applyQuaternion(wq[B.hips]).add(wp[B.hips]);
      const fyaw = i === 0 ? fl.yaw : fr.yaw, pitch = i === 0 ? fl.pitch : fr.pitch;
      _pole.set(Math.sin(fyaw), 0, Math.cos(fyaw));
      twoBone(_H, ANK[i], THIGH, SHIN, _pole, _a, _b, _u);
      basis(_t.copy(_a).negate(), _u, _qThigh);
      basis(_t.copy(_b).negate(), _u, _qShin);
      _qFoot.copy(FQ[i]);
      q[th].copy(_qi.copy(wq[B.hips]).invert()).multiply(_qThigh);
      q[sh].copy(_qi.copy(_qThigh).invert()).multiply(_qShin);
      q[ft].copy(_qi.copy(_qShin).invert()).multiply(_qFoot);
      q[to].setFromAxisAngle(X, -pitch);
    }

    // trunk: shoulders turn against the pelvis, lean with the state, tilt toward a grip
    const back = -0.8 * this.twist;
    const roll = this.gripOn ? -this.gripSide * 0.06 * L.grip : 0;
    q[B.spine].setFromAxisAngle(Y, back).multiply(_q.setFromAxisAngle(X, L.lean * 0.5)).multiply(_q2.setFromAxisAngle(Z, roll));
    q[B.chest].setFromAxisAngle(Y, back).multiply(_q.setFromAxisAngle(X, L.lean * 0.5));
    q[B.shoulderL].identity();
    q[B.shoulderR].identity();
    this.fkFrom(B.spine, B.chest);
    this.fkFrom(B.shoulderL, B.shoulderL);
    this.fkFrom(B.shoulderR, B.shoulderR);

    // arms: swing against the legs; the gripping arm reaches by IK, blended by the grip layer
    for (let k = 0; k < 2; k++) {
      const i = k as 0 | 1;
      const s = i === 0 ? 1 : -1;
      const shB = s > 0 ? B.shoulderL : B.shoulderR, up = s > 0 ? B.upperArmL : B.upperArmR, fo = s > 0 ? B.foreArmL : B.foreArmR, hd = s > 0 ? B.handL : B.handR;
      const same = ANK[i].z, other = ANK[1 - i].z;
      const swing = clamp(0.55 * (other - same), -0.4, 0.4) * L.swing;
      q[up].setFromAxisAngle(Z, s * 0.09).multiply(_q.setFromAxisAngle(X, -swing));
      q[fo].setFromAxisAngle(X, -(0.15 + 0.3 * Math.max(0, swing)));
      q[hd].identity();
      if (this.gripOn && s === this.gripSide && L.grip > 0.001) {
        const S = _H.set(BONES[up].offset[0], BONES[up].offset[1], BONES[up].offset[2]).applyQuaternion(wq[shB]).add(wp[shB]);
        // the grip in character space; the wrist stops short of it by the palm
        const dx = this.grip.x - this.x, dz = this.grip.z - this.z;
        _t.set(dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw), this.grip.y, dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw));
        _A.copy(S).sub(_t).normalize().multiplyScalar(0.07).add(_t);
        _pole.set(s * 0.55, -0.45, -0.6);
        twoBone(S, _A, UPPER_ARM, FOREARM, _pole, _a, _b, _u);
        _u.negate();
        basis(_t.copy(_a).negate(), _u, _qUp);
        basis(_t.copy(_b).negate(), _u, _qFore);
        _q.copy(_qi.copy(wq[shB]).invert()).multiply(_qUp);
        _q2.copy(_qi.copy(_qUp).invert()).multiply(_qFore);
        q[up].slerp(_q, L.grip);
        q[fo].slerp(_q2, L.grip);
      }
    }

    // head: turn to the target, shared between neck and head, within a person's range
    q[B.neck].identity();
    q[B.head].identity();
    if (this.lookOn && L.look > 0.001) {
      this.fkFrom(B.neck, B.neck);
      const dx = this.look.x - this.x, dz = this.look.z - this.z;
      _t.set(dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw), this.look.y, dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw));
      _t.sub(wp[B.neck]).sub(_p.set(0, 0.1, 0)).applyQuaternion(_qi.copy(wq[B.chest]).invert());
      const yaw = clamp(Math.atan2(_t.x, _t.z), -1.1, 1.1) * L.look;
      const pitch = clamp(Math.atan2(_t.y, Math.hypot(_t.x, _t.z)), -0.6, 0.4) * L.look;
      q[B.neck].setFromAxisAngle(Y, 0.4 * yaw).multiply(_q.setFromAxisAngle(X, -0.4 * pitch));
      q[B.head].setFromAxisAngle(Y, 0.6 * yaw).multiply(_q.setFromAxisAngle(X, -0.6 * pitch));
    }
  }

  /** Forward kinematics for bones `from`..`to` (by index; parents must already be done). */
  private fkFrom(from: number, to: number) {
    for (let k = from; k <= to; k++) {
      const p = BONES[k].parent;
      const o = BONES[k].offset;
      this.wp[k].set(o[0], o[1], o[2]).applyQuaternion(this.wq[p]).add(this.wp[p]);
      this.wq[k].copy(this.wq[p]).multiply(this.q[k]);
    }
  }

  /** Forward kinematics for the whole skeleton (the tests read it; drawing uses three.js's own). */
  fk() {
    this.wq[B.root].identity();
    this.wp[B.root].set(0, 0, 0);
    this.wq[B.hips].copy(this.q[B.hips]);
    this.wp[B.hips].copy(this.hips);
    for (let k = 2; k < BONES.length; k++) this.fkFrom(k, k);
  }

  /** A bone's joint in the room (after `fk`). */
  jointInRoom(bone: number, out: Vector3): Vector3 {
    const p = this.wp[bone];
    return out.set(this.x + rx(this.yaw, p.x, p.z), p.y, this.z + rz(this.yaw, p.x, p.z));
  }
}

// ankles, foot rotations and foot angles for the two legs (preallocated)
interface FootAngles {
  yaw: number;
  pitch: number;
}
const ANK = [new Vector3(), new Vector3()];
const FQ = [new Quaternion(), new Quaternion()];
const FP: FootAngles[] = [
  { yaw: 0, pitch: 0 },
  { yaw: 0, pitch: 0 },
];
