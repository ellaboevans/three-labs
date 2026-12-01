"use client";

/**
 * Draws the photographer (PRD-004 stage B): one skinned mesh (one draw call, plus one in the key
 * light's shadow pass) and a soft contact shadow under it. Posed from the director's body only
 * while it moves: at rest nothing here runs and the canvas stays idle (RULES 23). Hidden in Camera
 * view and while the player walks in first person (they are the photographer then).
 *
 * Not under StaticBatch (RULES 23b): it moves. Not baked (RULES 25): the room's fill lights it.
 */
import { STUDIO_ONLY_PHOTOGRAPHER } from "../studioOnly";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Bone, CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Skeleton, SkinnedMesh, Sphere, Vector3 } from "three";
import { CLOTH } from "../materials";
import { B, BONES, buildMesh } from "./rig";
import type { Photographer } from "./director";

export interface Model {
  group: Group;
  mesh: SkinnedMesh;
  bones: Bone[];
  triangles: number;
  dispose: () => void;
}

/** A soft round shadow, drawn once into a small canvas (no shader code, RULES 26). */
export function blobTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(0,0,0,1)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.45)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

export function buildModel(): Model {
  const { geometry, triangles } = buildMesh();
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: CLOTH.roughness, metalness: CLOTH.metalness });
  const bones = BONES.map((d) => {
    const b = new Bone();
    b.name = d.name;
    b.position.set(d.offset[0], d.offset[1], d.offset[2]);
    return b;
  });
  BONES.forEach((d, i) => {
    if (d.parent >= 0) bones[d.parent].add(bones[i]);
  });
  const mesh = new SkinnedMesh(geometry, material);
  mesh.name = "photographer";
  mesh.castShadow = true;
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  // a fixed, generous bound: the limbs move, and computing it from the skin each frame is costly
  mesh.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 1.25);
  const tex = blobTexture();
  const blobMat = new MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false });
  const blob = new Mesh(new PlaneGeometry(0.95, 0.95), blobMat);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.004;
  const group = new Group();
  group.name = "photographer";
  group.userData.noBatch = true;
  group.add(mesh, blob);
  return {
    group,
    mesh,
    bones,
    triangles,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      blob.geometry.dispose();
      blobMat.dispose();
      tex.dispose();
      mesh.skeleton.dispose();
    },
  };
}

/** Copy the body's pose onto the bones. */
export function applyPose(m: Model, crew: Photographer) {
  const b = crew.body;
  m.group.position.set(b.x, 0, b.z);
  m.group.rotation.set(0, b.yaw, 0);
  for (let i = 0; i < BONES.length; i++) m.bones[i].quaternion.copy(b.q[i]);
  m.bones[B.hips].position.copy(b.hips);
}

/* ---------- development: what it costs, and whether planted feet stay put as drawn ---------- */

const DEV = process.env.NODE_ENV === "development";
const COST = new Float32Array(2400);
let costN = 0;
const slip = { max: 0, sum: 0, n: 0, planted: [null, null] as (Vector3 | null)[] };
/** Frames over 2 ms: how long, and what the photographer was doing. */
let slow: { ms: number; phase: string | null }[] = [];
const _toe = new Vector3();
function devTrack(m: Model, crew: Photographer, ms: number) {
  COST[costN++ % COST.length] = ms;
  if (ms > 2 && slow.length < 20) slow.push({ ms, phase: crew.job?.phase ?? null });
  m.group.updateMatrixWorld(true);
  for (let i = 0; i < 2; i++) {
    const foot = crew.body.feet[i];
    m.bones[i === 0 ? B.toeL : B.toeR].getWorldPosition(_toe);
    const p = slip.planted[i];
    if (foot.swing) slip.planted[i] = null;
    else if (!p) slip.planted[i] = _toe.clone();
    else {
      const d = Math.hypot(_toe.x - p.x, _toe.z - p.z);
      slip.max = Math.max(slip.max, d);
      slip.sum += d;
      slip.n++;
    }
  }
}
/** Development only: per-frame cost of posing the photographer, and foot slip as drawn. */
export function crewDevStats(reset = false) {
  const n = Math.min(costN, COST.length);
  const xs = Array.from(COST.subarray(0, n)).sort((a, b) => a - b);
  const q = (p: number) => (n ? xs[Math.min(n - 1, Math.floor(p * n))] : 0);
  const out = { frames: n, ms: { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: n ? xs[n - 1] : 0 }, slow: [...slow], slipMm: { max: slip.max * 1000, mean: slip.n ? (slip.sum / slip.n) * 1000 : 0, samples: slip.n } };
  if (reset) {
    costN = 0;
    slow = [];
    slip.max = slip.sum = slip.n = 0;
    slip.planted = [null, null];
  }
  return out;
}

export default function PhotographerModel({ crew, visible }: { crew: Photographer; visible: boolean }) {
  const model = useMemo(() => buildModel(), []);
  useEffect(() => () => model.dispose(), [model]);
  const invalidate = useThree((s) => s.invalidate);
  // the pose last drawn: a request, Skip or a teleport changes it without a running job
  const drawn = useRef(-1);
  useEffect(() => crew.onWake(() => invalidate()), [crew, invalidate]);
  useEffect(() => crew.setHidden(!visible), [crew, visible]);
  useLayoutEffect(() => {
    applyPose(model, crew);
    drawn.current = crew.version;
    invalidate();
  }, [model, crew, invalidate]);
  useFrame((_, dt) => {
    const busy = crew.busy;
    if (!busy && drawn.current === crew.version) return;
    const t0 = DEV ? performance.now() : 0;
    if (busy) crew.advance(dt);
    applyPose(model, crew);
    drawn.current = crew.version;
    if (DEV) devTrack(model, crew, performance.now() - t0);
    invalidate();
  });
  return <primitive object={model.group} visible={visible} userData={STUDIO_ONLY_PHOTOGRAPHER} />;
}
