/**
 * Where a softbox's stand, monolight and power inlet are, as plain numbers (PHASES "Phase 9").
 * The softbox draws itself from these, and the cables start and end from them, so a cable can
 * never start somewhere the light is not. No React.
 */
import { Object3D, Quaternion, Vector3 } from "three";
import { depthFor } from "./softboxGeo";
import { panelDims, SUBJECT_Y, type BoxShape, type Vec3 } from "./lights";

export interface StandGeo {
  /** The softbox's turn (it faces the subject) and the way it faces. */
  quaternion: Quaternion;
  fwd: Vector3;
  depth: number;
  /** The monolight's centre, and the top of the stand's column. */
  M: Vec3;
  topY: number;
  legs: Vec3[];
  a0: number;
  hub: Vec3;
  /** The mains inlet on the monolight's back face, in the room, and the way a plug goes into it. */
  inlet: Vec3;
  inletDir: Vec3;
  /** The monolight's back face, in the light's own frame. */
  backZ: number;
}

export const LEG_REACH = 0.66;
export const LEG_R = 0.022;
export const HEAD_R = 0.19;

export function standGeo(pos: Vec3, shape: BoxShape, size: number): StandGeo {
  const [x, y, z] = pos;
  const [w, h] = panelDims(shape, size);
  const depth = depthFor(w, h);
  const o = new Object3D();
  o.position.set(x, y, z);
  o.lookAt(0, SUBJECT_Y, 0);
  const quaternion = o.quaternion.clone();
  const fwd = new Vector3(0 - x, SUBJECT_Y - y, 0 - z).normalize();
  const M = new Vector3(x, y, z).addScaledVector(fwd, -(depth + 0.22));
  const topY = Math.max(0.9, M.y - 0.34);
  const rear = new Vector3(-fwd.x, 0, -fwd.z);
  if (rear.lengthSq() < 1e-6) rear.set(0, 0, -1);
  rear.normalize();
  const a0 = Math.atan2(rear.z, rear.x);
  const legs = [0, 1, 2].map((k) => {
    const a = a0 + (k * 2 * Math.PI) / 3;
    return [M.x + Math.cos(a) * LEG_REACH, 0.02, M.z + Math.sin(a) * LEG_REACH] as Vec3;
  });
  const backZ = -depth - 0.22 - 0.19;
  const inlet = new Vector3(0, 0.09, backZ).applyQuaternion(quaternion).add(o.position);
  const inletDir = new Vector3(0, 0, 1).applyQuaternion(quaternion); // from the cable into the light
  return {
    quaternion,
    fwd,
    depth,
    M: M.toArray() as Vec3,
    topY,
    legs,
    a0,
    hub: [M.x, 0.5, M.z],
    inlet: inlet.toArray() as Vec3,
    inletDir: inletDir.toArray() as Vec3,
    backZ,
  };
}
