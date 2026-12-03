"use client";

/**
 * The photographer (ADR-005 "Photographer v2 adopted", PRD-004): the human-looking character the
 * owner built in Blender, modelled on the studio's maker with their consent. `?crew=v1` shows the
 * procedural v1 instead, and v1 also stands in while this one loads or if it cannot load.
 *
 * - The character is one .glb (`public/studio/crew/`, built by `scripts/crew-build.mjs` from the
 *   owner's MPFB2 export: MakeHuman assets and a walk from Quaternius's UAL, all CC0; ASSETS.md),
 *   fetched from this site only. One skinned mesh and one material (every part in one atlas), so
 *   he is one draw call, and one more in the key light's shadow pass (PRD-004 R13).
 * - The director and its body (`director.ts`, `body.ts`) still decide everything: where he stands,
 *   when each foot steps, the job. The idle and walk clips pose his upper body; `rigV2.ts` then puts
 *   the pelvis, legs and feet where the planner says, so a planted foot cannot slide, and adds the
 *   gripping arm (leaning when the stand is further than his arm) and the head's look.
 * - **Clip time is a function of the body's state**: the walk follows the feet's swings, the idle
 *   follows the body's own time plus the time he has spent breathing at rest. A job plays out the
 *   same every time.
 * - **At rest he breathes and blinks** (`alive.ts`): the owner's idle runs at `IDLE_HZ` frames a
 *   second, only while he could be seen (Studio view, on screen, within `IDLE_MAX_DISTANCE`, the tab
 *   in front) and never with "Reduce motion" (RULES 23 as amended). Otherwise he holds still and the
 *   canvas stays idle.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AnimationMixer, Frustum, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Sphere, Vector3, type AnimationAction, type MeshStandardMaterial, type SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { STUDIO_ONLY_PHOTOGRAPHER } from "../../studioOnly";
import type { Photographer } from "../director";
import PhotographerModel, { blobTexture } from "../PhotographerModel";
import { B } from "../rig";
import { markCrewIdleFrame } from "../idleFrame";
import { blinkAt, IDLE_HZ, idleMayRun } from "./alive";
import { applyPlanner, bindRig, gaitPhase, PALM, PLANNER_BONES, type RigV2 } from "./rigV2";
import meta from "./meta.json";

const DEV = process.env.NODE_ENV === "development";

interface Loaded {
  group: Group;
  rig: RigV2;
  mixer: AnimationMixer;
  idle: AnimationAction;
  walk: AnimationAction;
  mesh: SkinnedMesh;
  /** The blink shapes' slots in the mesh's morph influences (-1 if missing). */
  blink: [number, number];
  /** Walk-cycle position last frame, and the time he has spent breathing at rest. */
  state: { phase: number; idleExtra: number };
  dispose: () => void;
}

async function load(): Promise<Loaded> {
  const gltf = await new GLTFLoader().loadAsync(`/studio/crew/${meta.file}?v=${meta.sha256.slice(0, 10)}`);
  const model = gltf.scene;
  let mesh: SkinnedMesh | null = null;
  model.traverse((o) => {
    const m = o as SkinnedMesh;
    if (m.isSkinnedMesh && !mesh) mesh = m;
  });
  if (!mesh) throw new Error("photographer v2: no skinned mesh");
  const m: SkinnedMesh = mesh;
  m.castShadow = true;
  // the soles' height from the positions themselves: three's bounding box also widens by the face
  // shapes' offsets, which would put him that much too high
  const pos = m.geometry.getAttribute("position");
  let soleY = Infinity;
  for (let i = 0; i < pos.count; i++) soleY = Math.min(soleY, pos.getY(i));
  // a fixed, generous bound: the limbs move, and computing it from the skin each frame is costly
  m.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 1.3);
  m.frustumCulled = true;
  const mat = m.material as MeshStandardMaterial;
  if (mat.map) mat.map.anisotropy = 4;
  const dict = m.morphTargetDictionary ?? {};
  const blink: [number, number] = [dict.eyeBlinkLeft ?? -1, dict.eyeBlinkRight ?? -1];

  const rig = bindRig(model, soleY);
  model.position.y = rig.lift;

  // the clips: everything but the legs, which are the planner's (the build already left them out)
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
    group, rig, mixer, idle, walk, mesh: m, blink,
    state: { phase: 0, idleExtra: 0 },
    dispose: () => {
      mixer.stopAllAction();
      m.geometry.dispose();
      for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) t?.dispose();
      mat.dispose();
      m.skeleton.dispose();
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
  const own = b.time + m.state.idleExtra;
  m.idle.time = own % idleD;
  m.walk.time = ((meta.clips.walk.leftSwingStart + m.state.phase) % 1) * walkD;
  m.idle.setEffectiveWeight(1 - w);
  m.walk.setEffectiveWeight(w);
  m.mixer.update(0);
  b.fk();
  applyPlanner(m.rig, b);
  // blinks on his own clock; eyes open with reduced motion
  const inf = m.mesh.morphTargetInfluences;
  if (inf) {
    const k = crew.reduced ? 0 : blinkAt(own);
    if (m.blink[0] >= 0) inf[m.blink[0]] = k;
    if (m.blink[1] >= 0) inf[m.blink[1]] = k;
  }
  m.group.position.set(b.x, 0, b.z);
  m.group.rotation.set(0, b.yaw, 0);
}

/* ---------- development: what it costs, whether planted feet stay put, whether the hand arrives ---------- */

const COST = new Float32Array(2400);
let costN = 0;
const slip = { max: 0, sum: 0, n: 0, planted: [new Vector3(), new Vector3()], has: [false, false] };
/** While the hand is fully on the stand: how far the wrist is from where it should be (a palm short of the grip). */
const grip = { max: 0, sum: 0, v1Max: 0, v1Sum: 0, n: 0 };
const idleTicks = { n: 0 };
const _ball = new Vector3(), _wrist = new Vector3();
function track(m: Loaded, crew: Photographer, ms: number) {
  COST[costN++ % COST.length] = ms;
  m.group.updateMatrixWorld(true);
  for (let i = 0; i < 2; i++) {
    m.rig.legs[i].ball.getWorldPosition(_ball);
    if (crew.body.feet[i].swing) slip.has[i] = false;
    else if (!slip.has[i]) {
      slip.planted[i].copy(_ball);
      slip.has[i] = true;
    } else {
      const p = slip.planted[i];
      const d = Math.hypot(_ball.x - p.x, _ball.z - p.z);
      slip.max = Math.max(slip.max, d);
      slip.sum += d;
      slip.n++;
    }
  }
  const b = crew.body;
  if (b.gripOn && b.fsm.layers().grip > 0.999) {
    m.rig.arms[b.gripSide > 0 ? 0 : 1].lower.children[0]?.getWorldPosition(_wrist);
    const e = Math.abs(_wrist.distanceTo(b.grip) - PALM);
    grip.max = Math.max(grip.max, e);
    grip.sum += e;
    // the v1 body's own wrist at the same moment, for comparison (its hand joint, turned into the room)
    const h = b.wp[b.gripSide > 0 ? B.handL : B.handR];
    _wrist.set(h.x * Math.cos(b.yaw) + h.z * Math.sin(b.yaw) + b.x, h.y, -h.x * Math.sin(b.yaw) + h.z * Math.cos(b.yaw) + b.z);
    const e1 = Math.abs(_wrist.distanceTo(b.grip) - PALM);
    grip.v1Max = Math.max(grip.v1Max, e1);
    grip.v1Sum += e1;
    grip.n++;
  }
}
function stats(reset = false) {
  const n = Math.min(costN, COST.length);
  const xs = Array.from(COST.subarray(0, n)).sort((a, b) => a - b);
  const q = (p: number) => (n ? xs[Math.min(n - 1, Math.floor(p * n))] : 0);
  const out = {
    frames: n,
    idleTicks: idleTicks.n,
    ms: { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: n ? xs[n - 1] : 0 },
    slipMm: { max: slip.max * 1000, mean: slip.n ? (slip.sum / slip.n) * 1000 : 0, samples: slip.n },
    gripMm: { maxError: grip.max * 1000, meanError: grip.n ? (grip.sum / grip.n) * 1000 : 0, v1MaxError: grip.v1Max * 1000, v1MeanError: grip.n ? (grip.v1Sum / grip.n) * 1000 : 0, samples: grip.n },
  };
  if (reset) {
    costN = 0;
    idleTicks.n = 0;
    slip.max = slip.sum = slip.n = 0;
    slip.has[0] = slip.has[1] = false;
    grip.max = grip.sum = grip.v1Max = grip.v1Sum = grip.n = 0;
  }
  return out;
}

const _frustum = new Frustum(), _pv = new Matrix4(), _chest = new Vector3(), _sphere = new Sphere(new Vector3(), 1.1);

function V2({ crew, visible, rest, onFail }: { crew: Photographer; visible: boolean; rest: boolean; onFail: () => void }) {
  const [model, setModel] = useState<Loaded | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  const get = useThree((s) => s.get);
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
      .catch((e: unknown) => {
        console.warn("The photographer's character did not load; showing the simple one instead.", e);
        if (live) onFail();
      });
    return () => {
      live = false;
      got?.dispose();
    };
  }, [onFail]);

  useEffect(() => crew.onWake(() => invalidate()), [crew, invalidate]);
  useEffect(() => crew.setHidden(!visible), [crew, visible]);
  useLayoutEffect(() => {
    if (!model) return;
    pose(model, crew);
    drawn.current = crew.version;
    invalidate();
  }, [model, crew, invalidate]);

  // the idle at rest: a few frames a second, only while someone could see him breathe
  useEffect(() => {
    // resting behind the Render dialog or the video editor: no one can see it, so no idle (RULES 23)
    if (!model || !visible || rest) return;
    const step = 1 / IDLE_HZ;
    const timer = window.setInterval(() => {
      const { camera } = get();
      const b = crew.body;
      _chest.set(b.x, 1.3, b.z);
      _sphere.center.set(b.x, 0.9, b.z);
      camera.updateMatrixWorld();
      _frustum.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const may = idleMayRun({
        visible,
        busy: crew.busy,
        reducedMotion: crew.reduced,
        pageHidden: document.hidden,
        distance: camera.position.distanceTo(_chest),
        inView: _frustum.intersectsSphere(_sphere),
      });
      if (!may) return;
      model.state.idleExtra += step;
      dirty.current = true;
      idleTicks.n++;
      markCrewIdleFrame();
      invalidate();
    }, 1000 / IDLE_HZ);
    return () => window.clearInterval(timer);
  }, [model, crew, visible, rest, invalidate, get]);

  // development: the stats hook
  useEffect(() => {
    if (!DEV || !model) return;
    const api = { stats, info: () => ({ file: meta.file, bytes: meta.bytes, triangles: meta.triangles, bones: meta.bones, meshes: 1, shapes: Object.keys(model.mesh.morphTargetDictionary ?? {}), lift: model.rig.lift, idleHz: IDLE_HZ }) };
    (window as unknown as { __crewV2?: typeof api }).__crewV2 = api;
    return () => {
      delete (window as unknown as { __crewV2?: typeof api }).__crewV2;
    };
  }, [model]);

  useFrame((_, dt) => {
    // until he has loaded, v1 (drawn below) drives the director
    if (!model) return;
    const busy = crew.busy;
    if (!busy && drawn.current === crew.version && !dirty.current) return;
    const t0 = DEV ? performance.now() : 0;
    if (busy) crew.advance(dt);
    pose(model, crew);
    if (DEV) track(model, crew, performance.now() - t0);
    drawn.current = crew.version;
    const wasIdleTick = dirty.current && !busy;
    dirty.current = false;
    // an idle tick is one frame; anything else keeps frames coming while it changes
    if (!wasIdleTick) invalidate();
  });
  // v1 stands in until he has loaded (and for good if he cannot)
  return model ? <primitive object={model.group} visible={visible} /> : <PhotographerModel crew={crew} visible={visible} />;
}

export default function PhotographerV2({ crew, visible, rest = false }: { crew: Photographer; visible: boolean; rest?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [onFail] = useState(() => () => setFailed(true));
  return failed ? <PhotographerModel crew={crew} visible={visible} /> : <V2 crew={crew} visible={visible} rest={rest} onFail={onFail} />;
}
