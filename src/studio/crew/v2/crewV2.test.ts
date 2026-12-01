/**
 * Photographer v2 spike tests (ADR-005 "Photographer v2", PHASES "Phase 12"). Run with `npm test`.
 *
 * They run the planner override (`rigV2.ts`) on the character's real skeleton, read from the served
 * .glb, and hold in place: the served file is the one the build wrote and ASSETS.md records; a
 * planted foot does not move, whatever the clips do above it; the feet are where v1's are; knees
 * bend forward; and the spike stays behind its development switch.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Object3D, Quaternion, Vector3 } from "three";
import { Body } from "../body";
import { B, BALL } from "../rig";
import { applyPlanner, ballInModel, bindRig, gaitPhase, PLANNER_BONES, type RigV2 } from "./rigV2";
import meta from "./meta.json";

const root = process.cwd();
const GLB = path.join(root, "public", "studio", "crew", meta.file);
const STEP = 1 / 120;

interface Gltf {
  nodes: { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; mesh?: number }[];
  scenes: { nodes: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number; targets?: unknown[] }[] }[];
  accessors: { min?: number[]; count: number }[];
  animations: { name: string; channels: { target: { node: number; path: string } }[] }[];
  materials: { name: string; alphaMode?: string; doubleSided?: boolean }[];
  images: { uri?: string; mimeType?: string }[];
  skins: { joints: number[] }[];
}
function readGlb(): { json: Gltf; bytes: Buffer } {
  const bytes = readFileSync(GLB);
  assert.equal(bytes.toString("ascii", 0, 4), "glTF");
  return { json: JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12))) as Gltf, bytes };
}

/** The character's node tree as three.js objects in the bind pose, and the lowest point of his soles. */
function character(): { top: Object3D; soleY: number; json: Gltf } {
  const { json } = readGlb();
  const obs = json.nodes.map((n) => {
    const o = new Object3D();
    o.name = n.name ?? "";
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => obs[i].add(obs[c])));
  const top = new Object3D();
  json.scenes[0].nodes.forEach((i) => top.add(obs[i]));
  const soleY = Math.min(...json.meshes.flatMap((m) => m.primitives.map((p) => json.accessors[p.attributes.POSITION].min![1])));
  return { top, soleY, json };
}

/** Put a clip-like disturbance on the upper body and pelvis, as a walk clip would: the planner must not care. */
function disturb(rig: RigV2, t: number) {
  const wob = new Quaternion().setFromAxisAngle(new Vector3(0.3, 1, 0.2).normalize(), 0.25 * Math.sin(t * 5));
  rig.pelvis.quaternion.multiply(wob);
  rig.spine[1].quaternion.multiply(wob);
}

describe("photographer v2: the served file", () => {
  const { json, bytes } = readGlb();
  it("is the file the build wrote, and is in the assets register (RULES 28f, 39)", () => {
    assert.equal(bytes.length, meta.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), meta.sha256);
    const register = readFileSync(path.join(root, "ASSETS.md"), "utf8");
    for (const sum of [meta.sha256, meta.from.character, meta.from.clips]) assert.ok(register.includes(sum), `${sum.slice(0, 12)}… is not in ASSETS.md`);
  });
  it("is inside the proposed budget for triangles and bones, and says how many draw calls it is (ADR-005 §8)", () => {
    const tris = json.meshes.reduce((n, m) => n + m.primitives.reduce((k, p) => k + json.accessors[p.indices].count / 3, 0), 0);
    assert.equal(tris, meta.triangles);
    assert.ok(tris <= 35_000, `${tris} triangles`);
    assert.ok(json.skins[0].joints.length <= 90);
    assert.equal(json.meshes.length, meta.meshes);
  });
  it("carries nothing from outside: every picture is embedded", () => {
    for (const img of json.images) assert.ok(!img.uri && img.mimeType === "image/webp");
  });
  it("has no blended materials: opaque, or a cut-out for hair, brows and lashes", () => {
    for (const m of json.materials) {
      assert.notEqual(m.alphaMode, "BLEND", m.name);
      assert.equal(m.alphaMode === "MASK", /hair|eyebrow|eyelash/i.test(m.name), m.name);
    }
  });
  it("has an idle and a walk that turn bones and never move them", () => {
    assert.deepEqual(json.animations.map((a) => a.name).sort(), ["idle", "walk"]);
    for (const a of json.animations) {
      assert.ok(a.channels.every((c) => c.target.path === "rotation"), a.name);
      assert.ok(!a.channels.some((c) => (json.nodes[c.target.node].name ?? "").toLowerCase() === "root"), "the root is the planner's");
    }
    // the walk's two swings are half a cycle apart
    const w = meta.clips.walk;
    const gap = Math.abs(w.leftSwingStart - w.rightSwingStart);
    assert.ok(Math.abs(Math.min(gap, 1 - gap) - 0.5) < 0.06, `swings ${gap} of a cycle apart`);
  });
});

describe("photographer v2: the planner keeps the feet", () => {
  const { top, soleY } = character();
  const rig = bindRig(top, soleY);

  it("reads a believable skeleton: legs and arms of a person, soles a little under the origin", () => {
    for (const leg of rig.legs) {
      assert.ok(leg.l1 > 0.35 && leg.l1 < 0.5 && leg.l2 > 0.38 && leg.l2 < 0.52, `leg ${leg.l1} + ${leg.l2}`);
      assert.ok(leg.ankleToBall.z > 0.08, "the ball is ahead of the ankle: he faces +z");
    }
    for (const arm of rig.arms) assert.ok(arm.l1 > 0.2 && arm.l1 < 0.35 && arm.l2 > 0.2 && arm.l2 < 0.35);
    assert.ok(rig.legs[0].thigh.position.x * rig.legs[1].thigh.position.x < 0, "a left and a right leg");
    assert.ok(rig.lift >= 0 && rig.lift < 0.05, `lift ${rig.lift}`);
    assert.ok(rig.pelvisRestY > 0.85 && rig.pelvisRestY < 1.05);
  });

  it("names the bones the planner owns, and they are the legs", () => {
    assert.deepEqual([...PLANNER_BONES].sort(), ["ball_l", "ball_r", "calf_l", "calf_r", "foot_l", "foot_r", "thigh_l", "thigh_r"]);
  });

  /** Walk the body along a path; return the worst drift of a planted ball, and the worst gap to v1's ball. */
  function run(path: (t: number) => [number, number, number], seconds: number, wobble: boolean) {
    const b = new Body();
    const [x0, z0, y0] = path(0);
    b.teleport(x0, z0, y0);
    const planted: (Vector3 | null)[] = [null, null];
    const ball = new Vector3(), room = new Vector3();
    let slip = 0, gap = 0, kneeBack = 0, minPelvis = Infinity;
    const rest = { pq: rig.pelvis.quaternion.clone(), sq: rig.spine[1].quaternion.clone() };
    for (let t = 0; t < seconds; t += STEP) {
      const [x, z, yaw] = path(t);
      b.fsm.go(b.speed > 0.08 ? "walk" : "idle");
      b.tick(STEP, x, z, yaw);
      b.fk();
      // what a clip would have left on the bones this frame
      rig.pelvis.quaternion.copy(rest.pq);
      rig.spine[1].quaternion.copy(rest.sq);
      if (wobble) disturb(rig, t);
      applyPlanner(rig, b);
      minPelvis = Math.min(minPelvis, rig.pelvis.position.length());
      for (let i = 0; i < 2; i++) {
        ballInModel(rig, i as 0 | 1, ball);
        // v1's ball, at this character's ball height
        const toe = b.wp[i === 0 ? B.toeL : B.toeR];
        gap = Math.max(gap, Math.hypot(ball.x - toe.x, ball.z - toe.z, ball.y - (rig.legs[i].ballY + toe.y - BALL.y)));
        // in the room: turned by the body's yaw, moved to where it stands
        room.set(ball.x * Math.cos(b.yaw) + ball.z * Math.sin(b.yaw) + b.x, ball.y, -ball.x * Math.sin(b.yaw) + ball.z * Math.cos(b.yaw) + b.z);
        if (b.feet[i].swing) planted[i] = null;
        else if (!planted[i]) planted[i] = room.clone();
        else slip = Math.max(slip, room.distanceTo(planted[i]!));
        // the knee bends the way the foot points: it is on that side of the line from hip to ankle
        const leg = rig.legs[i];
        const thighQ = new Quaternion().copy(rig.rootQ).multiply(rig.pelvis.quaternion).multiply(leg.thigh.quaternion);
        const knee = new Vector3().copy(leg.calf.position).applyQuaternion(thighQ);
        const line = new Vector3().copy(leg.foot.position).applyQuaternion(thighQ.multiply(leg.calf.quaternion)).add(knee);
        const bend = knee.clone().addScaledVector(line, -knee.dot(line) / line.lengthSq());
        const ahead = new Vector3(0, 0, 1).applyQuaternion(b.wq[i === 0 ? B.toeL : B.toeR]);
        if (bend.dot(ahead) < -1e-3) kneeBack++;
      }
    }
    return { slip, gap, steps: b.steps, kneeBack, minPelvis };
  }

  it("a planted foot does not move on a straight walk, under a clip that sways the pelvis and trunk", () => {
    const r = run((t) => [0, Math.min(4, 1.2 * t), 0], 5, true);
    assert.ok(r.steps >= 4, `${r.steps} steps`);
    assert.ok(r.slip < 1e-4, `a planted foot moved ${(r.slip * 1000).toFixed(3)} mm`);
    assert.ok(r.gap < 1e-4, `his ball is ${(r.gap * 1000).toFixed(3)} mm from the planner's`);
    assert.equal(r.kneeBack, 0, "a knee bent backward");
  });

  it("nor on a curve, nor turning on the spot", () => {
    const curve = run((t) => [2 * Math.sin(0.5 * t), 2 - 2 * Math.cos(0.5 * t), 0.5 * t], 6, true);
    assert.ok(curve.slip < 1e-4 && curve.gap < 1e-4, `curve: slip ${(curve.slip * 1000).toFixed(3)} mm, gap ${(curve.gap * 1000).toFixed(3)} mm`);
    const spot = run((t) => [0, 0, Math.min(2.6, 1.3 * t)], 4, true);
    assert.ok(spot.steps >= 2 && spot.slip < 1e-4 && spot.gap < 1e-4, `on the spot: slip ${(spot.slip * 1000).toFixed(3)} mm`);
  });

  it("the walk clip's time follows the feet: left swing is the first half of the cycle, right the second", () => {
    const b = new Body();
    b.teleport(0, 0, 0);
    let prev = 0, sawLeft = false, sawRight = false;
    for (let t = 0; t < 4; t += STEP) {
      b.fsm.go(b.speed > 0.08 ? "walk" : "idle");
      b.tick(STEP, 0, Math.min(3, 1.2 * t), 0);
      const p = gaitPhase(b, prev);
      assert.ok(p >= 0 && p <= 1);
      if (b.feet[0].swing) {
        assert.ok(p <= 0.5);
        sawLeft = true;
      } else if (b.feet[1].swing) {
        assert.ok(p >= 0.5);
        sawRight = true;
      } else assert.ok(p === 0 || p === 0.5, `waiting at ${p}`);
      prev = p;
    }
    assert.ok(sawLeft && sawRight);
  });
});

describe("photographer v2: behind its switch", () => {
  it("is loaded only in development, and only when asked for", () => {
    const scene = readFileSync(path.join(root, "src", "components", "StudioScene.tsx"), "utf8");
    assert.match(scene, /const PhotographerV2 = process\.env\.NODE_ENV === "development" \? lazy\(\(\) => import\("@\/studio\/crew\/v2\/PhotographerV2"\)\) : null;/);
    assert.match(scene, /get\("crew"\) === "v2"/);
    // nothing else in the studio reaches the spike
    assert.equal((scene.match(/crew\/v2\//g) ?? []).length, 1);
  });
});
