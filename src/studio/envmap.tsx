"use client";

import { createContext, useEffect, useRef, useState } from "react";
import { useThree } from "@react-three/fiber";
import {
  BackSide,
  BoxGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Vector3,
  type Texture,
  type WebGLRenderTarget,
} from "three";
import { buildBody, buildPanel, depthFor, diffuserTexture } from "./softboxGeo";
import { CYC, ROOM } from "./shots";
import { kelvinToColor, panelDims, SUBJECT_Y, type LightCfg, type LightId } from "./lights";
import { perfCounters, useAblations } from "./perf/bridge";
import { ENV_SIZE_INTERACTIVE } from "./quality";
import { MOOD_SPECS, type Mood } from "./mood";

export interface EnvValue {
  /** The baked reflection map; null for the first frame or two. */
  map: Texture | null;
  /** Exposure scale (2^EV), so reflections brighten and darken with the lights. */
  exposure: number;
}

/** The reflection environment for glossy materials (glass, chrome, acrylic, gold). */
export const EnvContext = createContext<EnvValue>({ map: null, exposure: 1 });

/**
 * Photographs of glossy things are mostly photographs of what they reflect.
 * RectAreaLight gives the right *lighting* but not a visible reflection of the
 * softbox, so this builds a small stand-in scene (the softboxes as glowing,
 * fabric-textured panels with their black bodies, the paper backdrop, any
 * black cards) and bakes it into a PMREM cube map from the subject's position.
 * Glossy materials use it as their envMap, so a strip box shows up as a crisp
 * vertical highlight on the bottle and a rough surface blurs it, as in real life.
 */
function buildEnvScene(lights: Record<LightId, LightCfg>, backdrop: string, flags: boolean, mood: Mood) {
  const spec = MOOD_SPECS[mood];
  const scene = new Scene();
  const disposables: { dispose: () => void }[] = [];
  const add = (m: Mesh) => {
    scene.add(m);
    disposables.push(m.geometry, m.material as MeshBasicMaterial);
    return m;
  };

  // the room as the mood has it: brick walls and a ceiling, with the tall windows down the left wall
  const rw = ROOM.x1 - ROOM.x0, rd = ROOM.z1 - ROOM.z0;
  const shell = add(new Mesh(new BoxGeometry(rw, ROOM.h, rd), new MeshBasicMaterial({ color: new Color(...spec.shellReflect), side: BackSide })));
  shell.position.set(0, ROOM.h / 2, (ROOM.z0 + ROOM.z1) / 2);
  for (const z of [-0.6, 2.4, 5.4, 8.4, 11.4]) {
    const win = add(new Mesh(new PlaneGeometry(2.2, 3.6), new MeshBasicMaterial({ color: new Color(...spec.windowReflect), side: DoubleSide })));
    win.position.set(ROOM.x0 + 0.05, 2.9, z);
    win.rotation.y = Math.PI / 2;
  }
  // overhead LED battens
  for (const z of [-0.4, 5.2, 10.6]) {
    const led = add(new Mesh(new PlaneGeometry(20, 0.1), new MeshBasicMaterial({ color: new Color(1.1, 1.05, 0.95), side: DoubleSide })));
    led.position.set(0, ROOM.h - 0.56, z);
    led.rotation.x = Math.PI / 2;
  }

  // The cyc is lit by the softboxes, so make it brighter the more light there is.
  const power = (Object.values(lights) as LightCfg[]).reduce((s, l) => s + (l.on ? l.intensity : 0), 0);
  const k = Math.min(1.2, Math.max(0.12, 0.1 + power * 0.02));
  const paper = new Color(backdrop).multiplyScalar(k);
  const wall = add(new Mesh(new PlaneGeometry(CYC.halfW * 2, ROOM.h), new MeshBasicMaterial({ color: paper, side: DoubleSide })));
  wall.position.set(0, ROOM.h / 2, ROOM.z0 + 0.02);
  const floor = add(new Mesh(new PlaneGeometry(CYC.halfW * 2, CYC.floorZ + 1), new MeshBasicMaterial({ color: paper.clone().multiplyScalar(0.8), side: DoubleSide })));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.002, (CYC.floorZ - 1) / 2);

  for (const l of Object.values(lights) as LightCfg[]) {
    const [w, h] = panelDims(l.shape, l.size);
    const depth = depthFor(w, h);
    const holder = new Object3D();
    holder.position.set(...l.pos);
    holder.lookAt(0, SUBJECT_Y, 0); // plain Object3D: +Z faces the subject
    scene.add(holder);

    const body = new Mesh(buildBody(l.shape, w, h), new MeshBasicMaterial({ color: "#040405", side: DoubleSide }));
    const col = kelvinToColor(l.temp).multiplyScalar(l.on ? 0.7 + l.intensity * 0.4 : 0.02);
    const panel = new Mesh(
      buildPanel(l.shape, w, h),
      new MeshBasicMaterial({ map: diffuserTexture(l.shape), color: col, side: DoubleSide }),
    );
    panel.position.z = 0.003;
    holder.add(body, panel);
    disposables.push(body.geometry, body.material as MeshBasicMaterial, panel.geometry, panel.material as MeshBasicMaterial);
    void depth;
  }

  if (flags) {
    // Black cards beside the subject: they show up as dark reflections, giving the
    // dark glass body with bright edge lines that product shooters are after.
    for (const sign of [-1, 1]) {
      const card = add(new Mesh(new BoxGeometry(1.2, 1.7, 0.03), new MeshBasicMaterial({ color: "#010101" })));
      card.position.set(sign * 1.55, 0.95, 0.5);
      card.rotation.y = sign * -0.35;
    }
  }
  return { scene, disposables };
}

/** A change this soon after the previous rebuild counts as part of a burst (a slider, a drag). */
const BURST_MS = 200;
/** After a burst, the full-size rebuild waits this long for quiet. */
const SETTLE_MS = 250;

/**
 * The reflection map for the current setup (ADR-002 §3). While a light is being dragged, or while
 * changes arrive in a burst, it is rebuilt at a small size (ENV_SIZE_INTERACTIVE); one full-size
 * rebuild follows on release or after a short quiet spell. `size` is the tier's settled size.
 */
export function useStudioEnv(
  lights: Record<LightId, LightCfg>,
  backdrop: string,
  flags: boolean,
  { size, dragging, mood }: { size: number; dragging: boolean; mood: Mood },
) {
  const gl = useThree((s) => s.gl);
  const [env, setEnv] = useState<Texture | null>(null);
  const pmrem = useRef<PMREMGenerator | null>(null);
  const current = useRef<WebGLRenderTarget | null>(null);
  const lastBuild = useRef(-Infinity);
  const lastSize = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bumped when a burst has gone quiet, to trigger the full-size rebuild.
  const [settled, setSettled] = useState(0);
  // Dev perf harness only: keep the existing map instead of rebuilding. Always false otherwise.
  const frozen = useAblations().envRebuild;

  // Anything that changes the reflections.
  const key = JSON.stringify([
    (Object.values(lights) as LightCfg[]).map((l) => [l.pos, l.intensity, l.temp, l.size, l.shape, l.on]),
    backdrop,
    flags,
    mood,
  ]);

  const lastKey = useRef("");
  useEffect(() => {
    if (frozen && current.current) return;
    const small = Math.min(size, ENV_SIZE_INTERACTIVE);
    const changed = key !== lastKey.current;
    const burst = performance.now() - lastBuild.current < BURST_MS;
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = null;
    let buildSize: number | null;
    if (dragging) buildSize = changed ? small : null; // full size waits for release
    else if (changed && burst) {
      buildSize = small;
      settleTimer.current = setTimeout(() => setSettled((n) => n + 1), SETTLE_MS);
    } else if (changed || lastSize.current !== size) buildSize = size;
    else buildSize = null;
    if (buildSize === null) return;
    const build = buildSize;
    // One frame of delay coalesces bursts (dragging a light changes this every pointer move).
    const raf = requestAnimationFrame(() => {
      lastBuild.current = performance.now();
      lastSize.current = build;
      lastKey.current = key;
      if (process.env.NODE_ENV === "development") {
        perfCounters.envRebuilds++;
        perfCounters.envBySize[build] = (perfCounters.envBySize[build] ?? 0) + 1;
      }
      pmrem.current ??= new PMREMGenerator(gl);
      const { scene, disposables } = buildEnvScene(lights, backdrop, flags, mood);
      const rt = pmrem.current.fromScene(scene, 0, 0.1, 80, {
        size: build,
        position: new Vector3(0, SUBJECT_Y, 0),
      });
      disposables.forEach((d) => d.dispose());
      const old = current.current;
      current.current = rt;
      setEnv(rt.texture);
      // let the frame that still references the old map finish first
      if (old) setTimeout(() => old.dispose(), 200);
    });
    return () => cancelAnimationFrame(raf);
    // `key` covers every input that matters; lights/backdrop/flags are read inside.
    // `settled` re-runs it after a burst so the full-size map follows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, gl, frozen, size, dragging, settled]);

  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
      current.current?.dispose();
      pmrem.current?.dispose();
      pmrem.current = null;
    },
    [],
  );

  return env;
}
