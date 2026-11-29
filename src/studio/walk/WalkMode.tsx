"use client";

/**
 * First-person walking in Studio view (PRD-004 stage A, ADR-005 item 7). Lives inside the canvas,
 * loaded only when the user first walks (it brings Rapier with it).
 *
 * It drives the Studio-view camera itself (the camera is never re-created, RULES 23a): eye at
 * 1.6 m, WASD or the arrow keys to walk, the mouse to look (pointer lock), Shift to hurry. Walking
 * is UI state, not part of the scene document: a setup does not remember where you stood.
 *
 * Collision is the Rapier capsule of `walker.ts` against the proxies of `proxies.ts`; the scene
 * document's lights, camera, cards and props move their proxies with them.
 *
 * In development it also installs `window.__walk`: the scripted lap, and the coverage check that
 * compares the proxies with the meshes actually drawn.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3, type Mesh, type Object3D } from "three";
import { ROOM } from "../shots";
import { createLapDriver, LAP, type LapStatus } from "./lap";
import { BAND, contains, dynamicProxies, staticProxies, type DynamicScene, type Proxy } from "./proxies";
import { BODY, createWalk, loadRapier, SPEED, type Walk } from "./walker";

export type WalkKind = "user" | "lap" | "lap-loop";

export interface WalkStatus {
  ready: boolean;
  /** Rapier failed to load: walking is not possible in this browser. */
  error: string | null;
}

/** Keys that walk and turn, by `KeyboardEvent.code` (the physical key, so it works on any layout). */
const KEYS = {
  fwd: ["KeyW", "ArrowUp"],
  back: ["KeyS", "ArrowDown"],
  left: ["KeyA"],
  right: ["KeyD"],
  turnL: ["ArrowLeft"],
  turnR: ["ArrowRight"],
  hurry: ["ShiftLeft", "ShiftRight"],
} as const;
const ALL_KEYS = new Set<string>(Object.values(KEYS).flat());
const LOOK = 0.0022; // radians per pixel of mouse movement
const TURN = 1.8; // radians per second with the arrow keys
const PITCH_MAX = 1.35;

/** What the dev tools see. */
interface WalkProbe {
  kind: WalkKind;
  pos: () => { x: number; z: number; yaw: number; pitch: number };
  /** The lap's status, in a lap. */
  lap: () => LapStatus | null;
  /** Frames on which the capsule overlapped a proxy (should stay 0), and frames walked. */
  overlaps: () => { frames: number; overlapping: number; tags: string[] };
  /** Every drawn triangle between the ankles and above the head must be inside a proxy. */
  coverage: () => CoverageResult;
  /** Stand at a spot (exactly, if the walker fits there), looking along a heading (for screenshots). */
  stand: (x: number, z: number, yaw: number, pitch?: number) => { x: number; z: number };
  proxies: () => Proxy[];
}
declare global {
  interface Window {
    __walk?: WalkProbe;
  }
}

export default function WalkMode({
  kind, scene, onStatus, onPaused,
}: {
  kind: WalkKind;
  scene: DynamicScene;
  onStatus: (s: WalkStatus) => void;
  /** Pointer lock was lost (Esc): the studio shows "click to keep walking". */
  onPaused: (paused: boolean) => void;
}) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const get = useThree((s) => s.get);

  const walkRef = useRef<Walk | null>(null);
  const look = useRef({ yaw: 0, pitch: 0 });
  const vel = useRef({ x: 0, z: 0 });
  const held = useRef(new Set<string>());
  const lap = useRef<ReturnType<typeof createLapDriver> | null>(null);
  const count = useRef({ frames: 0, overlapping: 0, tags: new Set<string>() });
  const dyn = useMemo(() => dynamicProxies(scene), [scene]);
  const dynRef = useRef(dyn);
  const statusRef = useRef(onStatus);
  const pausedRef = useRef(onPaused);
  useEffect(() => {
    statusRef.current = onStatus;
    pausedRef.current = onPaused;
  });

  // Load Rapier and stand the walker where the camera is, facing the way it faces.
  useEffect(() => {
    let live = true;
    const cam = get().camera;
    const dir = cam.getWorldDirection(new Vector3());
    look.current = { yaw: Math.atan2(-dir.x, -dir.z), pitch: 0 };
    const prevOrder = cam.rotation.order;
    loadRapier().then(
      (R) => {
        if (!live) return;
        const start = kind === "user" ? { x: cam.position.x, z: cam.position.z } : { x: (LAP[0] as { to: [number, number] }).to[0], z: (LAP[0] as { to: [number, number] }).to[1] };
        const w = createWalk(R, staticProxies(), start);
        w.setDynamic(dynRef.current);
        walkRef.current = w;
        if (kind !== "user") {
          lap.current = createLapDriver(w);
          look.current = { yaw: Math.PI, pitch: 0 };
        }
        cam.rotation.order = "YXZ";
        statusRef.current({ ready: true, error: null });
        get().invalidate();
      },
      () => live && statusRef.current({ ready: false, error: "Walking could not start in this browser (its physics engine did not load)." }),
    );
    return () => {
      live = false;
      const w = walkRef.current;
      walkRef.current = null;
      lap.current = null;
      w?.free();
      // Back to orbiting: look at a point ahead of where the walker stood.
      const c = get().controls as unknown as { target: Vector3; update: () => void } | null;
      const camNow = get().camera;
      camNow.rotation.order = prevOrder;
      if (c) {
        const { yaw } = look.current;
        const tx = Math.min(ROOM.x1 - 1, Math.max(ROOM.x0 + 1, camNow.position.x - Math.sin(yaw) * 4));
        const tz = Math.min(ROOM.z1 - 1, Math.max(ROOM.z0 + 1, camNow.position.z - Math.cos(yaw) * 4));
        c.target.set(tx, 1.2, tz);
        c.update();
      }
      get().invalidate();
    };
  }, [kind, get]);

  // The scene document moved something: move its proxies (and step aside if it landed on the walker).
  useEffect(() => {
    dynRef.current = dyn;
    walkRef.current?.setDynamic(dyn);
    invalidate();
  }, [dyn, invalidate]);

  // Keyboard and mouse, for the user's own walk.
  useEffect(() => {
    if (kind !== "user") return;
    const el = gl.domElement;
    const keys = held.current;
    const typing = (e: Event) => {
      const t = e.target as HTMLElement | null;
      return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || !!t?.isContentEditable;
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || !ALL_KEYS.has(e.code)) return;
      keys.add(e.code);
      if (e.code.startsWith("Arrow")) e.preventDefault(); // no page scrolling while walking
      invalidate();
    };
    const up = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };
    const blur = () => keys.clear();
    const move = (e: MouseEvent) => {
      if (document.pointerLockElement !== el) return;
      const l = look.current;
      l.yaw -= e.movementX * LOOK;
      l.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, l.pitch - e.movementY * LOOK));
      invalidate();
    };
    const lock = () => pausedRef.current(document.pointerLockElement !== el);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    document.addEventListener("mousemove", move);
    document.addEventListener("pointerlockchange", lock);
    lock();
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      document.removeEventListener("mousemove", move);
      document.removeEventListener("pointerlockchange", lock);
      keys.clear();
      if (document.pointerLockElement === el) document.exitPointerLock();
    };
  }, [kind, gl, invalidate]);

  // Every frame: move, collide, put the camera at the eye.
  useFrame((state, delta) => {
    const w = walkRef.current;
    if (!w) return;
    const dt = Math.min(delta, 0.1); // after an idle spell the first delta can be seconds long
    const l = look.current;
    let moving = false;
    if (lap.current) {
      const st = lap.current.step(dt);
      // turn smoothly toward the direction of travel
      let d = st.heading - l.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      l.yaw += d * Math.min(1, dt * 4);
      if (st.done && kind === "lap-loop") {
        w.placeNear((LAP[0] as { to: [number, number] }).to[0], (LAP[0] as { to: [number, number] }).to[1]);
        lap.current = createLapDriver(w);
      }
      moving = !st.done;
    } else {
      const h = held.current;
      const on = (keys: readonly string[]) => keys.some((k) => h.has(k));
      const f = (on(KEYS.fwd) ? 1 : 0) - (on(KEYS.back) ? 1 : 0);
      const r = (on(KEYS.right) ? 1 : 0) - (on(KEYS.left) ? 1 : 0);
      const turn = (on(KEYS.turnL) ? 1 : 0) - (on(KEYS.turnR) ? 1 : 0);
      if (turn) l.yaw += turn * TURN * dt;
      const speed = on(KEYS.hurry) ? SPEED.hurry : SPEED.walk;
      const n = Math.hypot(f, r) || 1;
      // yaw 0 looks down -z; forward is (-sin, -cos), right is (cos, -sin)
      const sy = Math.sin(l.yaw), cy = Math.cos(l.yaw);
      const tx = ((-sy * f + cy * r) / n) * speed;
      const tz = ((-cy * f - sy * r) / n) * speed;
      const v = vel.current;
      const k = 1 - Math.exp(-dt / 0.09); // a tenth of a second to get going or stop
      v.x += (tx - v.x) * k;
      v.z += (tz - v.z) * k;
      if (Math.abs(v.x) < 1e-3 && Math.abs(v.z) < 1e-3 && !f && !r) {
        v.x = 0;
        v.z = 0;
      } else w.move(v.x * dt, v.z * dt);
      moving = v.x !== 0 || v.z !== 0 || turn !== 0;
    }
    // development only, and not in the perf harness's loop (it would add its own cost to the timing)
    if (process.env.NODE_ENV === "development" && kind !== "lap-loop") {
      const c = count.current;
      c.frames++;
      const o = w.overlapping();
      if (o.length) {
        c.overlapping++;
        o.forEach((t) => c.tags.add(t));
      }
    }
    const cam = state.camera;
    cam.position.set(w.pos.x, BODY.eye, w.pos.z);
    cam.rotation.set(l.pitch, l.yaw, 0, "YXZ");
    if (moving) state.invalidate();
  });

  // Development only: the lap, the counters and the coverage check, for the harness and screenshots.
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const probe: WalkProbe = {
      kind,
      pos: () => ({ x: walkRef.current?.pos.x ?? NaN, z: walkRef.current?.pos.z ?? NaN, yaw: look.current.yaw, pitch: look.current.pitch }),
      lap: () => lap.current?.status ?? null,
      overlaps: () => ({ frames: count.current.frames, overlapping: count.current.overlapping, tags: [...count.current.tags] }),
      coverage: () => coverage(get().scene, [...staticProxies(), ...dynRef.current]),
      stand: (x, z, yaw, pitch = 0) => {
        const w = walkRef.current;
        const p = !w ? { x: NaN, z: NaN } : w.placeAt(x, z) ? { x, z } : w.placeNear(x, z);
        look.current = { yaw, pitch };
        get().invalidate();
        return p;
      },
      proxies: () => [...staticProxies(), ...dynRef.current],
    };
    window.__walk = probe;
    return () => {
      if (window.__walk === probe) delete window.__walk;
    };
  }, [kind, get]);

  return null;
}

/* ------------------------------------------------------------------ */
/* Coverage: do the proxies contain what is drawn? (development only)   */
/* ------------------------------------------------------------------ */

export interface CoverageResult {
  meshes: number;
  triangles: number;
  /** Points sampled on drawn triangles inside the room, between BAND.low and BAND.high. */
  points: number;
  /** Of those, how many no proxy contains (within 2 cm). */
  uncovered: number;
  /** The worst offenders: which mesh, how many points, and one of them. */
  misses: { mesh: string; points: number; sample: [number, number, number] }[];
}

/** The name of a mesh and its nearest named ancestors, to say what it is. */
function label(o: Object3D): string {
  const names: string[] = [];
  for (let p: Object3D | null = o; p && names.length < 3; p = p.parent) if (p.name) names.push(p.name);
  const g = (o as Mesh).geometry;
  return `${names.join(" < ") || "(unnamed)"} [${g?.type ?? "?"}]`;
}

function shown(o: Object3D): boolean {
  if (!o.visible && !o.userData.batchedInto) return false;
  for (let p = o.parent; p; p = p.parent) if (!p.visible) return false;
  return true;
}

function coverage(root: Object3D, proxies: Proxy[]): CoverageResult {
  const res: CoverageResult = { meshes: 0, triangles: 0, points: 0, uncovered: 0, misses: [] };
  const byMesh = new Map<string, { points: number; sample: [number, number, number] }>();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), p = new Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || m.name.startsWith("batch:") || !shown(m)) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    // decals that are not things (the baked contact shadow): transparent and not writing depth
    if (mat && mat.transparent && !mat.depthWrite) return;
    const pos = m.geometry.getAttribute("position");
    if (!pos) return;
    res.meshes++;
    const idx = m.geometry.getIndex();
    const tris = idx ? idx.count / 3 : pos.count / 3;
    const name = label(m);
    for (let t = 0; t < tris; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld);
      b.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld);
      c.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld);
      if (Math.max(a.y, b.y, c.y) < BAND.low || Math.min(a.y, b.y, c.y) > BAND.high) continue;
      res.triangles++;
      // sample the triangle every 10 cm or so
      const edge = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      const n = Math.max(1, Math.min(24, Math.ceil(edge / 0.1)));
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= n - i; j++) {
          const u = i / n, v = j / n, w = 1 - u - v;
          p.set(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v);
          if (p.y < BAND.low || p.y > BAND.high) continue;
          if (p.x < ROOM.x0 || p.x > ROOM.x1 || p.z < ROOM.z0 || p.z > ROOM.z1) continue;
          res.points++;
          const pt: [number, number, number] = [p.x, p.y, p.z];
          if (proxies.some((q) => contains(q, pt, 0.02))) continue;
          res.uncovered++;
          const e = byMesh.get(name);
          if (e) e.points++;
          else byMesh.set(name, { points: 1, sample: [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)] });
        }
      }
    }
  });
  res.misses = [...byMesh.entries()].map(([mesh, e]) => ({ mesh, ...e })).sort((x, y) => y.points - x.points).slice(0, 40);
  return res;
}
