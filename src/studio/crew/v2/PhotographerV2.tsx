"use client";

/**
 * Photographer v2 spike (ADR-005 "Photographer v2", PHASES "Phase 12"): DEVELOPMENT ONLY, behind
 * `?crew=v2`. Draws the human-looking character in place of the procedural one.
 *
 * - The character is one .glb (`public/studio/crew/`, built by `scripts/crew-build.mjs` from an
 *   MPFB2 character and two Quaternius UAL clips, both CC0; ASSETS.md). It is fetched from this
 *   site only; no decoder or other file is needed.
 * - The director and its body (`director.ts`, `body.ts`) are unchanged and still decide everything:
 *   where he stands, when each foot steps, the job. The idle and walk clips pose his upper body;
 *   `rigV2.ts` then puts the pelvis, legs and feet where the planner says, so a planted foot cannot
 *   slide, and adds the gripping arm and the head's look as v1 does.
 * - **Clip time is a function of the body's state**, not of the clock: the walk follows the feet's
 *   swings, the idle follows the body's own time. So the same request still plays out the same way
 *   (RULES 29), and at rest nothing runs (RULES 23), as with v1.
 * - `&idle=12` is a measuring aid only: it lets the idle clip run at that many frames a second
 *   while he is at rest, to see what a breathing idle would cost (PRD-004 R12). Off by default.
 *
 * Eight skinned meshes (eight draw calls, and eight more in the key light's shadow pass): one per
 * material, as exported. The contact shadow is v1's.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AnimationMixer, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Sphere, Vector3, type AnimationAction, type Material, type MeshStandardMaterial, type SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { STUDIO_ONLY_PHOTOGRAPHER } from "../../studioOnly";
import type { Photographer } from "../director";
import { blobTexture } from "../PhotographerModel";
import { B } from "../rig";
import { applyPlanner, bindRig, gaitPhase, PLANNER_BONES, type RigV2 } from "./rigV2";
import meta from "./meta.json";

interface Loaded {
  group: Group;
  rig: RigV2;
  mixer: AnimationMixer;
  idle: AnimationAction;
  walk: AnimationAction;
  meshes: SkinnedMesh[];
  /** Walk-cycle position last frame, and extra idle time from the `idle=` aid. */
  state: { phase: number; idleExtra: number };
  dispose: () => void;
}

async function load(): Promise<Loaded> {
  const gltf = await new GLTFLoader().loadAsync(`/studio/crew/${meta.file}?v=${meta.sha256.slice(0, 10)}`);
  const model = gltf.scene;
  const meshes: SkinnedMesh[] = [];
  let soleY = Infinity;
  model.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    meshes.push(m);
    m.castShadow = true;
    m.geometry.computeBoundingBox();
    soleY = Math.min(soleY, m.geometry.boundingBox!.min.y);
    // a fixed, generous bound: the limbs move, and computing it from the skin each frame is costly
    m.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 1.3);
    const mat = m.material as MeshStandardMaterial;
    if (mat.map) mat.map.anisotropy = 4;
  });
  const rig = bindRig(model, soleY);
  model.position.y = rig.lift;

  // the clips: everything but the legs, which are the planner's
  const clip = (name: string) => {
    const c = gltf.animations.find((a) => a.name === name);
    if (!c) throw new Error(`photographer v2: no clip called ${name}`);
    c.tracks = c.tracks.filter((t) => !PLANNER_BONES.has(t.name.split(".")[0].toLowerCase()));
    return c;
  };
  const mixer = new AnimationMixer(model);
  const idle = mixer.clipAction(clip("idle")), walk = mixer.clipAction(clip("walk"));
  idle.play();
  walk.play();

  const tex = blobTexture();
  const blobMat = new MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false });
  const blob = new Mesh(new PlaneGeometry(0.95, 0.95), blobMat);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.004;
  const group = new Group();
  group.name = "photographer-v2";
  group.userData = { ...STUDIO_ONLY_PHOTOGRAPHER, noBatch: true };
  group.add(model, blob);
  return {
    group, rig, mixer, idle, walk, meshes,
    state: { phase: 0, idleExtra: 0 },
    dispose: () => {
      mixer.stopAllAction();
      for (const m of meshes) {
        m.geometry.dispose();
        const mat = m.material as MeshStandardMaterial;
        for (const t of [mat.map, mat.normalMap]) t?.dispose();
        (mat as Material).dispose();
        m.skeleton.dispose();
      }
      blob.geometry.dispose();
      blobMat.dispose();
      tex.dispose();
    },
  };
}

/** Pose the character from the director's body. */
function pose(m: Loaded, crew: Photographer) {
  const b = crew.body;
  const w = Math.min(1, Math.max(0, b.fsm.layers().swing));
  m.state.phase = gaitPhase(b, m.state.phase);
  const idleD = meta.clips.idle.duration, walkD = meta.clips.walk.duration;
  m.idle.time = (b.time + m.state.idleExtra) % idleD;
  m.walk.time = ((meta.clips.walk.leftSwingStart + m.state.phase) % 1) * walkD;
  m.idle.setEffectiveWeight(1 - w);
  m.walk.setEffectiveWeight(w);
  m.mixer.update(0);
  b.fk();
  applyPlanner(m.rig, b);
  m.group.position.set(b.x, 0, b.z);
  m.group.rotation.set(0, b.yaw, 0);
}

/* ---------- development: what it costs, and whether planted feet stay put as drawn ---------- */

const COST = new Float32Array(2400);
let costN = 0;
const slip = { max: 0, sum: 0, n: 0, planted: [null, null] as (Vector3 | null)[] };
/** While the hand is fully on the stand: how far the wrist is from where it should be (a palm short of the grip). */
const grip = { max: 0, sum: 0, v1Max: 0, v1Sum: 0, n: 0 };
const _ball = new Vector3(), _wrist = new Vector3();
function track(m: Loaded, crew: Photographer, ms: number) {
  COST[costN++ % COST.length] = ms;
  m.group.updateMatrixWorld(true);
  for (let i = 0; i < 2; i++) {
    m.rig.legs[i].ball.getWorldPosition(_ball);
    const p = slip.planted[i];
    if (crew.body.feet[i].swing) slip.planted[i] = null;
    else if (!p) slip.planted[i] = _ball.clone();
    else {
      const d = Math.hypot(_ball.x - p.x, _ball.z - p.z);
      slip.max = Math.max(slip.max, d);
      slip.sum += d;
      slip.n++;
    }
  }
  const b = crew.body;
  if (b.gripOn && b.fsm.layers().grip > 0.999) {
    m.rig.arms[b.gripSide > 0 ? 0 : 1].lower.children[0]?.getWorldPosition(_wrist);
    const e = Math.abs(_wrist.distanceTo(b.grip) - 0.07);
    grip.max = Math.max(grip.max, e);
    grip.sum += e;
    // the v1 body's own wrist at the same moment, for comparison (its hand joint, turned into the room)
    const h = b.wp[b.gripSide > 0 ? B.handL : B.handR];
    _wrist.set(h.x * Math.cos(b.yaw) + h.z * Math.sin(b.yaw) + b.x, h.y, -h.x * Math.sin(b.yaw) + h.z * Math.cos(b.yaw) + b.z);
    const e1 = Math.abs(_wrist.distanceTo(b.grip) - 0.07);
    grip.v1Max = Math.max(grip.v1Max, e1);
    grip.v1Sum += e1;
    grip.n++;
  }
}
function stats(reset = false) {
  const n = Math.min(costN, COST.length);
  const xs = Array.from(COST.subarray(0, n)).sort((a, b) => a - b);
  const q = (p: number) => (n ? xs[Math.min(n - 1, Math.floor(p * n))] : 0);
  const out = { frames: n, ms: { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: n ? xs[n - 1] : 0 }, slipMm: { max: slip.max * 1000, mean: slip.n ? (slip.sum / slip.n) * 1000 : 0, samples: slip.n }, gripMm: { maxError: grip.max * 1000, meanError: grip.n ? (grip.sum / grip.n) * 1000 : 0, v1MaxError: grip.v1Max * 1000, v1MeanError: grip.n ? (grip.v1Sum / grip.n) * 1000 : 0, samples: grip.n } };
  if (reset) {
    costN = 0;
    slip.max = slip.sum = slip.n = 0;
    slip.planted = [null, null];
    grip.max = grip.sum = grip.v1Max = grip.v1Sum = grip.n = 0;
  }
  return out;
}

/** `&idle=<frames a second>`: a measuring aid, 0 when absent. */
const idleHz = () => {
  const v = Number(new URLSearchParams(window.location.search).get("idle"));
  return Number.isFinite(v) && v > 0 && v <= 60 ? v : 0;
};

export default function PhotographerV2({ crew, visible }: { crew: Photographer; visible: boolean }) {
  const [model, setModel] = useState<Loaded | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  const drawn = useRef(-1);
  const dirty = useRef(false);

  useEffect(() => {
    let live = true;
    let got: Loaded | null = null;
    load()
      .then((m) => {
        if (!live) return m.dispose();
        got = m;
        setModel(m);
      })
      .catch((e: unknown) => console.error("photographer v2 did not load:", e));
    return () => {
      live = false;
      got?.dispose();
    };
  }, []);

  useEffect(() => crew.onWake(() => invalidate()), [crew, invalidate]);
  useEffect(() => crew.setHidden(!visible), [crew, visible]);
  useLayoutEffect(() => {
    if (!model) return;
    pose(model, crew);
    drawn.current = crew.version;
    invalidate();
  }, [model, crew, invalidate]);

  // development aids: the stats hook, and the optional running idle
  useEffect(() => {
    if (!model) return;
    const api = { stats, info: () => ({ file: meta.file, bytes: meta.bytes, triangles: meta.triangles, bones: meta.bones, meshes: model.meshes.length, lift: model.rig.lift, idleHz: idleHz() }) };
    (window as unknown as { __crewV2?: typeof api }).__crewV2 = api;
    const hz = idleHz();
    const timer = hz
      ? window.setInterval(() => {
          if (crew.busy || !visible || document.hidden) return;
          model.state.idleExtra += 1 / hz;
          dirty.current = true;
          invalidate();
        }, 1000 / hz)
      : 0;
    return () => {
      delete (window as unknown as { __crewV2?: typeof api }).__crewV2;
      if (timer) window.clearInterval(timer);
    };
  }, [model, crew, visible, invalidate]);

  useFrame((_, dt) => {
    const busy = crew.busy;
    if (!busy && drawn.current === crew.version && !dirty.current) return;
    const t0 = performance.now();
    if (busy) crew.advance(dt);
    if (model) {
      pose(model, crew);
      track(model, crew, performance.now() - t0);
    }
    drawn.current = crew.version;
    const wasIdleTick = dirty.current && !busy;
    dirty.current = false;
    // an idle tick is one frame; anything else keeps frames coming while it changes
    if (!wasIdleTick) invalidate();
  });
  return model ? <primitive object={model.group} visible={visible} /> : null;
}
