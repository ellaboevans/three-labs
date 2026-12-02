/**
 * Photographer v2 spike (ADR-005 "Photographer v2", PHASES "Phase 12"): putting the human-looking
 * character's skeleton where the v1 body says it must be.
 *
 * The character's clips (idle, walk) pose his whole skeleton first. Then this module overrides what
 * the footstep planner owns, so nothing a clip does can move a planted foot:
 *
 * - **Feet.** Each foot's ball goes exactly where v1's ball is (`Body.wp` of the toe joint), with
 *   v1's heading and heel lift. The ankle follows from the character's own foot length.
 * - **Pelvis.** At v1's height and sway, lowered if this character's legs (not v1's) need it to reach.
 * - **Legs.** Two-bone IK from the hip joints to the ankles, knees pointing the way the feet do.
 * - **The gripping arm**, blended in by the state machine's grip layer, and **the head's look**,
 *   as v1 does them. When the grip is further than his arm reaches, **he leans** toward it from the
 *   lower spine, only as far as needed (at most `LEAN_MAX`), so the hand arrives on the stand.
 *
 * Everything is in the character's own space (he faces +z, his left is +x, the floor is y = 0 less
 * `lift`), on three.js objects, so the Node tests run it on the real skeleton read from the .glb.
 * Nothing is allocated per frame (RULES 22).
 */
import { Matrix4, Quaternion, Vector3, type Object3D } from "three";
import { twoBone, type Body } from "../body";
import { B, BALL, HIP_Y } from "../rig";

const SIDES = ["l", "r"] as const;
/** The most a leg may stretch, as a share of its length (v1 uses the same). */
const REACH = 0.985;
/** The wrist stops this far short of the grip: the palm. */
export const PALM = 0.07;
/** The most he leans toward a grip out of reach, radians (about 37°). */
export const LEAN_MAX = 0.65;
/** He leans until the shoulder is this share of his arm's length from the wrist's target. */
const REACH_ARM = 0.97;

export interface LegRig {
  thigh: Object3D;
  calf: Object3D;
  foot: Object3D;
  ball: Object3D;
  l1: number;
  l2: number;
  /** frame(rest direction, rest bend)⁻¹ · rest rotation: turns a solved frame into the bone's rotation. */
  thighFix: Quaternion;
  calfFix: Quaternion;
  footRest: Quaternion;
  ballRest: Quaternion;
  /** From the ankle to the ball at rest, and the ball's height at rest. */
  ankleToBall: Vector3;
  ballY: number;
}
export interface ArmRig {
  clavicle: Object3D;
  upper: Object3D;
  lower: Object3D;
  l1: number;
  l2: number;
  upperFix: Quaternion;
  lowerFix: Quaternion;
}
export interface RigV2 {
  /** The bone above the pelvis ("Root"), which never moves: its rotation and position in the character's space. */
  rootQ: Quaternion;
  rootP: Vector3;
  pelvis: Object3D;
  pelvisRestY: number;
  spine: [Object3D, Object3D, Object3D];
  spine3Rest: Quaternion;
  neck: Object3D;
  head: Object3D;
  legs: [LegRig, LegRig];
  arms: [ArmRig, ArmRig];
  /** How far the soles are below y = 0 in the bind pose: the model is lifted by this. */
  lift: number;
}

// scratch
const _m = new Matrix4();
const _x = new Vector3(), _y = new Vector3(), _z = new Vector3();
const _a = new Vector3(), _b = new Vector3(), _u = new Vector3(), _pole = new Vector3(), _v = new Vector3(), _t = new Vector3();
const _P = new Vector3(), _H = [new Vector3(), new Vector3()], _ank = [new Vector3(), new Vector3()], _ballT = new Vector3();
const _q = new Quaternion(), _qi = new Quaternion(), _pelvisQ = new Quaternion(), _thighQ = new Quaternion(), _calfQ = new Quaternion(), _footQ = new Quaternion(), _ballQ = new Quaternion();
const _wq = new Quaternion(), _wp = new Vector3(), _shoulder = new Vector3(), _clavQ = new Quaternion(), _upQ = new Quaternion(), _loQ = new Quaternion(), _d = new Quaternion();
const _pivot = new Vector3(), _axis = new Vector3(), _arm0 = new Vector3(), _try = new Vector3(), _lean = new Quaternion(), _wristT = new Vector3();
const YUP = new Vector3(0, 1, 0);
const FWD = new Vector3(0, 0, 1);

/** A rotation whose +y is `dir` and whose +z is as near to `bend` as it can be. */
function frame(dir: Vector3, bend: Vector3, out: Quaternion): Quaternion {
  _y.copy(dir).normalize();
  _z.copy(bend).addScaledVector(_y, -bend.dot(_y));
  if (_z.lengthSq() < 1e-10) _z.copy(Math.abs(_y.x) < 0.9 ? _x.set(1, 0, 0) : _x.set(0, 0, 1)).addScaledVector(_y, -(Math.abs(_y.x) < 0.9 ? _y.x : _y.z));
  _z.normalize();
  _x.crossVectors(_y, _z);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

/** Rotation and position in the character's space of `o`, walking up to (and not including) `top`. Bind-time only: it allocates. */
function inModel(o: Object3D, top: Object3D): { q: Quaternion; p: Vector3 } {
  const q = new Quaternion(), p = new Vector3();
  for (let n: Object3D | null = o; n && n !== top; n = n.parent) {
    p.multiply(n.scale).applyQuaternion(n.quaternion).add(n.position);
    q.premultiply(n.quaternion);
  }
  return { q, p };
}

/**
 * Read the rig from the character as loaded, in its bind pose. `top` is the object the character
 * is placed with (its children are in the character's space); `soleY` is the lowest point of the
 * soles in the bind pose.
 */
export function bindRig(top: Object3D, soleY: number): RigV2 {
  const find = (name: string) => {
    let hit: Object3D | null = null;
    top.traverse((o) => {
      if (!hit && o.name.toLowerCase() === name) hit = o;
    });
    if (!hit) throw new Error(`photographer v2: no bone called ${name}`);
    return hit as Object3D;
  };
  const pelvis = find("pelvis");
  if (!pelvis.parent) throw new Error("photographer v2: the pelvis has no parent");
  const root = inModel(pelvis.parent, top);
  const legs = SIDES.map((s) => {
    const thigh = find(`thigh_${s}`), calf = find(`calf_${s}`), foot = find(`foot_${s}`), ball = find(`ball_${s}`);
    const T = inModel(thigh, top), C = inModel(calf, top), F = inModel(foot, top), Bl = inModel(ball, top);
    const fix = (q: Quaternion, from: Vector3, to: Vector3) => frame(new Vector3().subVectors(to, from), FWD, new Quaternion()).invert().multiply(q);
    return {
      thigh, calf, foot, ball,
      l1: C.p.distanceTo(T.p),
      l2: F.p.distanceTo(C.p),
      thighFix: fix(T.q, T.p, C.p),
      calfFix: fix(C.q, C.p, F.p),
      footRest: F.q,
      ballRest: Bl.q,
      ankleToBall: new Vector3().subVectors(Bl.p, F.p),
      ballY: Bl.p.y,
    };
  }) as [LegRig, LegRig];
  const arms = SIDES.map((s) => {
    const clavicle = find(`clavicle_${s}`), upper = find(`upperarm_${s}`), lower = find(`lowerarm_${s}`), hand = find(`hand_${s}`);
    const U = inModel(upper, top), L = inModel(lower, top), Hd = inModel(hand, top);
    // an elbow points backward: the rest bend direction
    const back = new Vector3(0, 0, -1);
    const fix = (q: Quaternion, from: Vector3, to: Vector3) => frame(new Vector3().subVectors(to, from), back, new Quaternion()).invert().multiply(q);
    return { clavicle, upper, lower, l1: L.p.distanceTo(U.p), l2: Hd.p.distanceTo(L.p), upperFix: fix(U.q, U.p, L.p), lowerFix: fix(L.q, L.p, Hd.p) };
  }) as [ArmRig, ArmRig];
  const spine: [Object3D, Object3D, Object3D] = [find("spine_01"), find("spine_02"), find("spine_03")];
  return {
    rootQ: root.q,
    rootP: root.p,
    pelvis,
    pelvisRestY: inModel(pelvis, top).p.y,
    spine,
    spine3Rest: inModel(spine[2], top).q,
    neck: find("neck_01"),
    head: find("head"),
    legs,
    arms,
    lift: -soleY,
  };
}

/** Bones a clip must not drive: the planner owns them. Lower-case names. */
export const PLANNER_BONES = new Set(SIDES.flatMap((s) => [`thigh_${s}`, `calf_${s}`, `foot_${s}`, `ball_${s}`]));

/** Where the walk clip should be for the body's gait: 0..1 of a two-step cycle, left swing first. `prev` is the last value. */
export function gaitPhase(body: Body, prev: number): number {
  const l = body.feet[0].swing, r = body.feet[1].swing;
  if (l) return 0.5 * Math.min(1, Math.max(0, l.t / l.T));
  if (r) return 0.5 + 0.5 * Math.min(1, Math.max(0, r.t / r.T));
  // both feet down: wait at the end of the last swing
  return prev < 0.25 || prev >= 0.75 ? 0 : 0.5;
}

/**
 * Override the clip's pose with what the planner owns. Call after the clips have been applied to
 * the bones and after `body.solve()` and `body.fk()`.
 */
export function applyPlanner(rig: RigV2, body: Body) {
  const L = body.fsm.layers();
  // the pelvis keeps the clip's rotation; its place is the planner's
  _pelvisQ.copy(rig.rootQ).multiply(rig.pelvis.quaternion);
  _P.set(body.hips.x, rig.pelvisRestY + (body.hips.y - HIP_Y), 0);

  // feet: the ball where v1's ball is, the ankle from this character's own foot
  for (let i = 0; i < 2; i++) {
    const leg = rig.legs[i];
    const toe = i === 0 ? B.toeL : B.toeR, ft = i === 0 ? B.footL : B.footR;
    _ballT.set(body.wp[toe].x, leg.ballY + (body.wp[toe].y - BALL.y), body.wp[toe].z);
    _ank[i].copy(leg.ankleToBall).applyQuaternion(body.wq[ft]).negate().add(_ballT);
    // the pelvis must be low enough for this leg to reach
    _H[i].copy(leg.thigh.position).applyQuaternion(_pelvisQ);
    const reach = REACH * (leg.l1 + leg.l2);
    const dh = Math.hypot(_ank[i].x - (_P.x + _H[i].x), _ank[i].z - (_P.z + _H[i].z));
    _P.y = Math.min(_P.y, _ank[i].y + Math.sqrt(Math.max(0, reach * reach - dh * dh)) - _H[i].y);
  }
  rig.pelvis.position.copy(_P).sub(rig.rootP).applyQuaternion(_qi.copy(rig.rootQ).invert());

  // legs
  for (let i = 0; i < 2; i++) {
    const leg = rig.legs[i];
    const toe = i === 0 ? B.toeL : B.toeR, ft = i === 0 ? B.footL : B.footR;
    _H[i].add(_P);
    // knees point the way the foot does
    _pole.copy(FWD).applyQuaternion(body.wq[toe]).setY(0).normalize();
    twoBone(_H[i], _ank[i], leg.l1, leg.l2, _pole, _a, _b, _u);
    frame(_a, _u, _thighQ).multiply(leg.thighFix);
    frame(_b, _u, _calfQ).multiply(leg.calfFix);
    _footQ.copy(body.wq[ft]).multiply(leg.footRest);
    _ballQ.copy(body.wq[toe]).multiply(leg.ballRest);
    leg.thigh.quaternion.copy(_qi.copy(_pelvisQ).invert()).multiply(_thighQ);
    leg.calf.quaternion.copy(_qi.copy(_thighQ).invert()).multiply(_calfQ);
    leg.foot.quaternion.copy(_qi.copy(_calfQ).invert()).multiply(_footQ);
    leg.ball.quaternion.copy(_qi.copy(_footQ).invert()).multiply(_ballQ);
  }

  // the trunk above the pelvis, as the clip left it: needed for the arm and the head
  trunk(rig);

  // the gripping arm: IK to the stand, blended in by the grip layer
  if (body.gripOn && L.grip > 0.001) {
    const arm = rig.arms[body.gripSide > 0 ? 0 : 1];
    shoulderOf(arm, _shoulder);
    // the grip in the character's space (the model is lifted, so the floor is lower by that much)
    const dx = body.grip.x - body.x, dz = body.grip.z - body.z;
    _t.set(dx * Math.cos(body.yaw) - dz * Math.sin(body.yaw), body.grip.y - rig.lift, dx * Math.sin(body.yaw) + dz * Math.cos(body.yaw));
    const reach = REACH_ARM * (arm.l1 + arm.l2);
    _v.copy(_shoulder).sub(_t).normalize().multiplyScalar(PALM).add(_t);
    if (_shoulder.distanceTo(_v) > reach) {
      // lean the trunk toward the grip about the lower spine's joint: the least angle that brings the shoulder within reach
      _pivot.copy(rig.spine[0].position).applyQuaternion(_pelvisQ).add(_P);
      _axis.set(_t.x - _pivot.x, 0, _t.z - _pivot.z);
      if (_axis.lengthSq() > 1e-8) {
        _try.copy(_axis).normalize();
        _axis.crossVectors(YUP, _try).normalize();
        _arm0.copy(_shoulder).sub(_pivot);
        let lo = 0, hi = LEAN_MAX;
        for (let k = 0; k < 14; k++) {
          const mid = (lo + hi) / 2;
          _try.copy(_arm0).applyQuaternion(_lean.setFromAxisAngle(_axis, mid)).add(_pivot);
          _wristT.copy(_try).sub(_t).normalize().multiplyScalar(PALM).add(_t);
          if (_try.distanceTo(_wristT) > reach) lo = mid;
          else hi = mid;
        }
        _lean.setFromAxisAngle(_axis, hi * L.grip);
        // spine_01's world turn becomes lean · (pelvis · spine_01): in the pelvis's frame, pelvis⁻¹ · lean · pelvis
        _q.copy(_qi.copy(_pelvisQ).invert()).multiply(_lean).multiply(_pelvisQ);
        rig.spine[0].quaternion.premultiply(_q);
        trunk(rig);
        shoulderOf(arm, _shoulder);
        _v.copy(_shoulder).sub(_t).normalize().multiplyScalar(PALM).add(_t);
      }
    }
    _pole.set(body.gripSide * 0.55, -0.45, -0.6);
    twoBone(_shoulder, _v, arm.l1, arm.l2, _pole, _a, _b, _u);
    frame(_a, _u, _upQ).multiply(arm.upperFix);
    frame(_b, _u, _loQ).multiply(arm.lowerFix);
    arm.upper.quaternion.slerp(_q.copy(_qi.copy(_clavQ).invert()).multiply(_upQ), L.grip);
    // the forearm's blend is made in its parent's frame as posed, so it follows the blended upper arm
    arm.lower.quaternion.slerp(_q.copy(_qi.copy(_upQ).invert()).multiply(_loQ), L.grip);
  }

  // the head's look: v1's neck and head turns, about the chest as it is now
  if (body.lookOn && L.look > 0.001) {
    // how far the chest has turned from its rest: v1's turns are given in the chest's own axes
    _d.copy(_wq).multiply(_qi.copy(rig.spine3Rest).invert());
    turn(rig.neck, body.q[B.neck]); // leaves the neck's rotation in _wq: the head's parent
    turn(rig.head, body.q[B.head]);
  }
}

/** The trunk's forward kinematics from the pelvis (`_P`, `_pelvisQ`): leaves the last spine bone's rotation in `_wq` and its joint in `_wp`. */
function trunk(rig: RigV2) {
  _wq.copy(_pelvisQ);
  _wp.copy(_P);
  for (const s of rig.spine) {
    _wp.add(_v.copy(s.position).applyQuaternion(_wq));
    _wq.multiply(s.quaternion);
  }
}

/** The shoulder joint (top of the upper arm) in the character's space, from the trunk in `_wq`/`_wp`. Sets `_clavQ`. */
function shoulderOf(arm: ArmRig, out: Vector3) {
  _clavQ.copy(_wq).multiply(arm.clavicle.quaternion);
  out.copy(arm.clavicle.position).applyQuaternion(_wq).add(_wp).add(_v.copy(arm.upper.position).applyQuaternion(_clavQ));
}

/** Turn `bone` (whose parent's rotation is in `_wq`) by v1's local turn `local`, given about the chest's axes (`_d`). Leaves the bone's rotation in `_wq`. */
function turn(bone: Object3D, local: Quaternion) {
  // world turn = chest · local · chest⁻¹, put in front of the bone's rotation as posed
  _q.copy(_d).multiply(local).multiply(_qi.copy(_d).invert());
  _loQ.copy(_q).multiply(_upQ.copy(_wq).multiply(bone.quaternion));
  bone.quaternion.copy(_qi.copy(_wq).invert()).multiply(_loQ);
  _wq.copy(_loQ);
}

/** The ball of foot `i` in the character's space as posed (walks the bones; for tests and the slip check). */
export function ballInModel(rig: RigV2, i: 0 | 1, out: Vector3): Vector3 {
  const leg = rig.legs[i];
  _wq.copy(rig.rootQ).multiply(rig.pelvis.quaternion);
  out.copy(rig.pelvis.position).applyQuaternion(rig.rootQ).add(rig.rootP);
  for (const b of [leg.thigh, leg.calf, leg.foot, leg.ball]) {
    out.add(_v.copy(b.position).applyQuaternion(_wq));
    _wq.multiply(b.quaternion);
  }
  return out;
}
