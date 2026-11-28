"use client";

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import {
  ContactShadows,
  Environment,
  Lightformer,
  OrbitControls,
  PerspectiveCamera,
} from "@react-three/drei";
import { Bloom, DepthOfField, EffectComposer, Noise, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import {
  BACKDROPS,
  DEFAULT_LIGHTS,
  PRESETS,
  panelDims,
  type BoxShape,
  type LightCfg,
  type LightId,
  type Vec3,
} from "@/studio/lights";
import { EnvContext, useStudioEnv } from "@/studio/envmap";
import { registerDriver, useAblations } from "@/studio/perf/bridge";
import { GHANA_FLAG_DESCRIPTION, US_FLAG_DESCRIPTION } from "@/studio/identity";
import { SoftBox } from "@/studio/softbox";
import { Subject } from "@/studio/bottle";
import { Backdrop, CameraModel, Flags, Props } from "@/studio/set";
import { Ceiling, Room, SetDressing } from "@/studio/room";
import {
  DEFAULT_POSE,
  focusDistance,
  poseToPos,
  ROOM,
  SHOTS,
  VIEWS,
  lerp,
  type CamPose,
  type RoomView,
} from "@/studio/shots";

// Dev-only measurement tools (PRD-002 R1, R2). The condition is a build-time constant,
// so production builds drop both imports and never emit the chunks.
const PerfProbe = process.env.NODE_ENV === "development" ? lazy(() => import("@/studio/perf/PerfProbe")) : null;
const PerfOverlay = process.env.NODE_ENV === "development" ? lazy(() => import("@/studio/perf/PerfOverlay")) : null;

// RectAreaLight needs its LTC lookup tables registered once, before first compile.
RectAreaLightUniformsLib.init();

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ASPECTS = { "1:1": 1, "4:5": 4 / 5, "3:2": 3 / 2, "16:9": 16 / 9 } as const;
type Aspect = keyof typeof ASPECTS;
type Mode = "studio" | "camera";
type Quality = "fast" | "high";

function CameraLook({ ty }: { ty: number }) {
  useFrame(({ camera }) => camera.lookAt(0, ty, 0));
  return null;
}

interface Ctl {
  target: Vector3;
  update: () => void;
  addEventListener: (t: string, f: () => void) => void;
  removeEventListener: (t: string, f: () => void) => void;
}

/**
 * Walks the Studio-view camera around the room: glides to a named view, runs the
 * slow auto-tour, and keeps the camera inside the walls whatever the user does.
 */
function StudioRig({
  dest, tour, onTourStop,
}: {
  dest: { id: number; view: RoomView } | null;
  tour: boolean;
  onTourStop: () => void;
}) {
  const controls = useThree((s) => s.controls) as unknown as Ctl | null;
  const flying = useRef(false);
  const a = useRef(new Vector3());
  const b = useRef(new Vector3());

  useEffect(() => {
    if (dest) flying.current = true;
  }, [dest]);

  useEffect(() => {
    if (!controls) return;
    const stop = () => {
      flying.current = false;
      if (tour) onTourStop();
    };
    controls.addEventListener("start", stop);
    return () => controls.removeEventListener("start", stop);
  }, [controls, tour, onTourStop]);

  useFrame((state, dt) => {
    const c = state.controls as unknown as Ctl | null;
    if (!c) return;
    const cam = state.camera;
    if (tour) {
      const t = state.clock.elapsedTime * 0.11;
      const az = Math.sin(t) * 0.95;
      const r = 8.6 + Math.sin(t * 0.7) * 1.6;
      cam.position.set(Math.sin(az) * r, 2.5 + Math.sin(t * 0.5 + 1) * 0.9, Math.cos(az) * r);
      c.target.set(0, 1.05, 0);
      c.update();
    } else if (flying.current && dest) {
      const k = 1 - Math.exp(-dt * 3.5);
      a.current.set(...dest.view.pos);
      b.current.set(...dest.view.target);
      cam.position.lerp(a.current, k);
      c.target.lerp(b.current, k);
      c.update();
      if (cam.position.distanceTo(a.current) < 0.03) flying.current = false;
    }
    const p = cam.position;
    p.x = clamp(p.x, ROOM.x0 + 0.6, ROOM.x1 - 0.6);
    p.z = clamp(p.z, ROOM.z0 + 0.4, ROOM.z1 - 0.6);
    p.y = clamp(p.y, 0.25, 18);
  });
  return null;
}

/** Everything that lives inside the canvas. */
function Stage({
  lights, sel, backdrop, flags, props, spin, camMode, pose, vfov, exposure,
  focusDist, focusRange, bokeh, dragging, quality, start, dest, tour,
  onSelect, onMove, onDrag, onTourStop,
}: {
  lights: Record<LightId, LightCfg>;
  sel: LightId;
  backdrop: string;
  flags: boolean;
  props: boolean;
  spin: boolean;
  camMode: boolean;
  pose: CamPose;
  vfov: number;
  exposure: number;
  focusDist: number;
  focusRange: number;
  bokeh: number;
  dragging: boolean;
  quality: Quality;
  start: RoomView;
  dest: { id: number; view: RoomView } | null;
  tour: boolean;
  onSelect: (id: LightId) => void;
  onMove: (id: LightId, x: number, z: number) => void;
  onDrag: (d: boolean) => void;
  onTourStop: () => void;
}) {
  // Bake what the glossy things reflect: the actual softboxes, backdrop and cards.
  const map = useStudioEnv(lights, backdrop, flags);
  const env = useMemo(() => ({ map, exposure }), [map, exposure]);
  // Costs the dev perf harness has switched off; always none outside development.
  const ab = useAblations();

  return (
    <EnvContext.Provider value={env}>
      <color attach="background" args={["#08080a"]} />

      {camMode ? (
        <PerspectiveCamera key="cam" makeDefault fov={vfov} near={0.1} far={80} position={poseToPos(pose)} />
      ) : (
        <PerspectiveCamera key="studio" makeDefault fov={45} near={0.15} far={80} position={start.pos} />
      )}
      {camMode ? <CameraLook ty={pose.ty} /> : null}
      <OrbitControls
        key={`orbit-${camMode ? "camera" : "studio"}`}
        makeDefault
        enabled={!camMode && !dragging}
        target={start.target}
        minDistance={1.5}
        maxDistance={32}
        maxPolarAngle={Math.PI / 2 - 0.02}
      />
      {!camMode && <StudioRig dest={dest} tour={tour} onTourStop={onTourStop} />}

      {/* a dim room so shadows aren't pitch black; the softboxes do the real work */}
      <Environment resolution={256} frames={1} environmentIntensity={0.14 * exposure}>
        <Lightformer form="rect" intensity={2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[10, 10, 1]} />
        <Lightformer form="rect" intensity={0.8} position={[-7, 2, 2]} rotation-y={Math.PI / 2} scale={[8, 4, 1]} />
        <Lightformer form="rect" intensity={0.8} position={[7, 2, 2]} rotation-y={-Math.PI / 2} scale={[8, 4, 1]} />
      </Environment>
      <ambientLight intensity={0.03 * exposure} />

      <Room exposure={exposure} />
      <Ceiling />
      <SetDressing lights={lights} />
      <Backdrop color={backdrop} />
      <Subject spin={spin} mirror={quality === "high" && camMode && !ab.mirror} />
      {props && <Props />}
      <Flags visible={flags && !camMode} />
      {!camMode && <CameraModel pose={pose} />}
      {/* baked once: the subject and props are static, and re-rendering this every frame is wasted work */}
      <ContactShadows position={[0, 0.082, 0]} opacity={0.4} scale={3.2} blur={2.2} far={1.2} resolution={512} frames={1} />

      {(Object.keys(lights) as LightId[]).map((id) => (
        <SoftBox
          key={id}
          cfg={lights[id]}
          selected={sel === id}
          gizmo={!camMode}
          exposure={exposure}
          shadow={id === "key"}
          onSelect={() => onSelect(id)}
          onMove={(x, z) => onMove(id, x, z)}
          onDrag={onDrag}
        />
      ))}

      {PerfProbe && (
        <Suspense fallback={null}>
          <PerfProbe />
        </Suspense>
      )}

      <EffectComposer multisampling={quality === "high" ? 4 : 0}>
        {camMode && !ab.dof ? <DepthOfField focusDistance={focusDist} focusRange={focusRange} bokehScale={bokeh} /> : <></>}
        {quality === "high" && !ab.bloom ? <Bloom intensity={0.3} luminanceThreshold={1.2} luminanceSmoothing={0.2} mipmapBlur /> : <></>}
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        {camMode ? <Vignette offset={0.28} darkness={0.55} /> : <></>}
        {camMode ? <Noise opacity={0.045} blendFunction={BlendFunction.SOFT_LIGHT} /> : <></>}
      </EffectComposer>
    </EnvContext.Provider>
  );
}

/* ------------------------------------------------------------------ */
/* UI                                                                  */
/* ------------------------------------------------------------------ */
const pill = (active: boolean) =>
  `rounded-lg px-2.5 py-1.5 text-xs transition ${
    active ? "bg-white text-black" : "text-white/65 hover:bg-white/10"
  }`;

function Slider({
  label, value, min, max, step, onChange, fmt,
}: {
  label: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; fmt?: (v: number) => string;
}) {
  return (
    <label className="block text-[11px] text-white/60">
      <span className="flex justify-between">
        {label}
        <span className="font-mono tabular-nums text-white/80">{fmt ? fmt(value) : value.toFixed(1)}</span>
      </span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-white"
      />
    </label>
  );
}

const SHAPES: { key: BoxShape; label: string }[] = [
  { key: "rect", label: "Rectangle" },
  { key: "strip", label: "Strip" },
  { key: "octa", label: "Octa" },
];

export default function StudioScene() {
  const [mode, setMode] = useState<Mode>("studio");
  const [lights, setLights] = useState<Record<LightId, LightCfg>>(DEFAULT_LIGHTS);
  const [sel, setSel] = useState<LightId>("key");
  const [backdrop, setBackdrop] = useState(PRESETS.rembrandt.backdrop);
  const [flags, setFlags] = useState(PRESETS.rembrandt.flags);
  const [preset, setPreset] = useState<string | null>("rembrandt");
  const [props, setProps] = useState(true);
  const [spin, setSpin] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [pose, setPose] = useState<CamPose>(DEFAULT_POSE);
  const poseRef = useRef<CamPose>(DEFAULT_POSE);
  const tween = useRef(0);
  const [shot, setShot] = useState<string | null>("hero");
  const [sweep, setSweep] = useState(false);
  const [viewKey, setViewKey] = useState("wide");
  const [start, setStart] = useState<RoomView>(VIEWS[0]);
  const [dest, setDest] = useState<{ id: number; view: RoomView } | null>(null);
  const [tour, setTour] = useState(false);
  const [ev, setEv] = useState(0);
  const [aspect, setAspect] = useState<Aspect>("4:5");
  const [flash, setFlash] = useState(false);
  const [quality, setQuality] = useState<Quality>("high");

  // The control panel folds away to give the whole window to the scene. Ephemeral UI state.
  const [panelOpen, setPanelOpen] = useState(true);
  const hideBtn = useRef<HTMLButtonElement>(null);
  const showBtn = useRef<HTMLButtonElement>(null);
  const panelToggled = useRef(false);
  const togglePanel = (open: boolean) => {
    panelToggled.current = true;
    setPanelOpen(open);
  };
  // Keep keyboard focus on the button that brings the panel back, and vice versa,
  // so focus never lands inside a hidden panel. Not on first load.
  useEffect(() => {
    if (!panelToggled.current) return;
    (panelOpen ? hideBtn : showBtn).current?.focus();
  }, [panelOpen]);

  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1280, h: 800 });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Lets the dev perf harness pin a fixed scene state. Nothing registers outside development.
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    return registerDriver({
      apply: (s) => {
        cancelAnimationFrame(tween.current);
        poseRef.current = s.pose;
        setPose(s.pose);
        setShot(null);
        setSweep(false);
        setMode(s.mode);
        setStart(s.view);
        setViewKey(s.view.key);
        setDest(null);
        setTour(false);
        setLights(s.lights);
        setBackdrop(s.backdrop);
        setFlags(s.flags);
        setPreset(null);
        setProps(s.props);
        setSpin(s.spin);
        setEv(s.ev);
        setQuality(s.quality);
        setDragging(false);
      },
      moveLight: (id, x, z) =>
        setLights((prev) => ({ ...prev, [id]: { ...prev[id], pos: [x, prev[id].pos[1], z] as Vec3 } })),
    });
  }, []);

  const exposure = 2 ** ev;
  const { focal, aperture } = pose;
  const vfov = (2 * Math.atan(12 / focal) * 180) / Math.PI; // 24 mm sensor height
  // focus on the front of the label (about a bottle radius toward the camera), not the bottle's axis
  const focusDist = focusDistance(pose);
  const bokeh = clamp((16 * (focal / 50)) / aperture, 0, 16);
  const focusRange = 0.5 + aperture * 0.22;

  const commit = (p: CamPose) => {
    poseRef.current = p;
    setPose(p);
  };
  /** A hand-set slider: the pose is now custom, and any glide or sweep stops. */
  const setPoseField = (patch: Partial<CamPose>) => {
    cancelAnimationFrame(tween.current);
    setShot(null);
    setSweep(false);
    commit({ ...poseRef.current, ...patch });
  };
  /** Glide the camera to a shot over about a second, taking the short way round. */
  const goShot = (key: string) => {
    const to = SHOTS.find((s) => s.key === key)!.pose;
    const from = poseRef.current;
    const dAz = ((to.az - from.az + 540) % 360) - 180;
    let t0 = -1;
    cancelAnimationFrame(tween.current);
    setShot(key);
    setSweep(false);
    const step = (now: number) => {
      if (t0 < 0) t0 = now;
      const t = Math.min(1, (now - t0) / 950);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      commit({
        az: from.az + dAz * e,
        h: lerp(from.h, to.h, e),
        dist: lerp(from.dist, to.dist, e),
        focal: lerp(from.focal, to.focal, e),
        aperture: lerp(from.aperture, to.aperture, e),
        ty: lerp(from.ty, to.ty, e),
      });
      if (t < 1) tween.current = requestAnimationFrame(step);
    };
    tween.current = requestAnimationFrame(step);
  };

  // slow camera sweep: a gentle arc either side of where the shot started
  useEffect(() => {
    if (!sweep) return;
    const centre = poseRef.current.az;
    const t0 = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      const az = clamp(centre + 38 * Math.sin(((now - t0) / 1000) * 0.4), -95, 95);
      const next = { ...poseRef.current, az };
      poseRef.current = next;
      setPose(next);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [sweep]);

  const viewSeq = useRef(0);
  const goView = (key: string) => {
    const view = VIEWS.find((v) => v.key === key)!;
    setViewKey(key);
    setTour(false);
    viewSeq.current += 1;
    setDest({ id: viewSeq.current, view });
  };
  const switchMode = (m: Mode) => {
    if (m === "studio") setStart(VIEWS.find((v) => v.key === viewKey) ?? VIEWS[0]);
    setTour(false);
    setMode(m);
  };

  // viewfinder frame, in CSS px
  const ratio = ASPECTS[aspect];
  let fh = size.h * 0.78;
  let fw = fh * ratio;
  if (fw > size.w * 0.86) {
    fw = size.w * 0.86;
    fh = fw / ratio;
  }

  const applyPreset = (key: string) => {
    const p = PRESETS[key];
    setPreset(key);
    setBackdrop(p.backdrop);
    setFlags(p.flags);
    setLights((prev) => {
      const next = { ...prev };
      (Object.keys(next) as LightId[]).forEach((id) => {
        next[id] = { ...prev[id], ...p.lights[id] };
      });
      return next;
    });
  };
  const patch = (id: LightId, p: Partial<LightCfg>) => {
    setPreset(null);
    setLights((prev) => ({ ...prev, [id]: { ...prev[id], ...p } }));
  };
  const move = (id: LightId, x: number, z: number) => {
    setPreset(null);
    setLights((prev) => ({ ...prev, [id]: { ...prev[id], pos: [x, prev[id].pos[1], z] as Vec3 } }));
  };

  const capture = () => {
    const canvas = box.current?.querySelector("canvas");
    const f = frame.current;
    if (!canvas || !f) return;
    const c = canvas.getBoundingClientRect();
    const r = f.getBoundingClientRect();
    const sx = canvas.width / c.width;
    const sy = canvas.height / c.height;
    const out = document.createElement("canvas");
    out.width = Math.round(r.width * sx);
    out.height = Math.round(r.height * sy);
    out.getContext("2d")!.drawImage(
      canvas, (r.left - c.left) * sx, (r.top - c.top) * sy, out.width, out.height, 0, 0, out.width, out.height,
    );
    out.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `studio-${aspect.replace(":", "x")}-${Math.round(focal)}mm-f${aperture.toFixed(1)}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, "image/png");
    setFlash(true);
    setTimeout(() => setFlash(false), 140);
  };

  const L = lights[sel];
  const camMode = mode === "camera";

  return (
    <div ref={box} className="relative h-screen w-full overflow-hidden bg-neutral-950 text-white">
      <Canvas shadows="variance" dpr={[1, 2]} camera={{ near: 0.15, far: 80 }} gl={{ preserveDrawingBuffer: true, antialias: true }}>
        <Stage
          lights={lights}
          sel={sel}
          backdrop={backdrop}
          flags={flags}
          props={props}
          spin={spin}
          camMode={camMode}
          pose={pose}
          vfov={vfov}
          exposure={exposure}
          focusDist={focusDist}
          focusRange={focusRange}
          bokeh={bokeh}
          dragging={dragging}
          quality={quality}
          start={start}
          dest={dest}
          tour={tour}
          onSelect={setSel}
          onMove={move}
          onDrag={setDragging}
          onTourStop={() => setTour(false)}
        />
      </Canvas>

      {/* viewfinder */}
      {camMode && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div
            ref={frame}
            className="relative border border-white/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]"
            style={{ width: fw, height: fh }}
          >
            {[33.33, 66.66].map((p) => (
              <span key={"v" + p} className="absolute inset-y-0 w-px bg-white/20" style={{ left: `${p}%` }} />
            ))}
            {[33.33, 66.66].map((p) => (
              <span key={"h" + p} className="absolute inset-x-0 h-px bg-white/20" style={{ top: `${p}%` }} />
            ))}
            <span className="absolute left-2 top-2 font-mono text-[11px] text-white/80">
              {Math.round(focal)}mm · f/{aperture.toFixed(1)} · {ev >= 0 ? "+" : ""}{ev.toFixed(1)} EV · {aspect}
            </span>
          </div>
        </div>
      )}
      <div
        className="pointer-events-none absolute inset-0 bg-white transition-opacity duration-150"
        style={{ opacity: flash ? 0.85 : 0 }}
      />

      {/* control panel; slides out of view when collapsed, and is inert so it cannot take focus */}
      <div
        id="studio-panel"
        inert={!panelOpen}
        className={`absolute bottom-4 left-4 top-4 flex w-[19.5rem] max-w-[calc(100vw-2rem)] flex-col gap-4 overflow-y-auto rounded-2xl border border-white/10 bg-black/45 p-4 backdrop-blur-xl transition-[translate,opacity] duration-200 ease-out ${
          panelOpen ? "" : "pointer-events-none -translate-x-[calc(100%+1.5rem)] opacity-0"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-base font-medium">Photo Studio</h1>
            <p className="mt-1 text-xs text-white/50">
              {camMode
                ? "Looking through the camera. Set the shot, then capture."
                : "Walk the studio. Drag a softbox on the floor to light the bottle."}
            </p>
          </div>
          <button
            ref={hideBtn}
            type="button"
            onClick={() => togglePanel(false)}
            aria-controls="studio-panel"
            aria-expanded={panelOpen}
            aria-label="Hide controls"
            title="Hide controls"
            className="-mr-1 -mt-1 shrink-0 rounded-lg p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        <div className="flex gap-1 rounded-xl bg-white/5 p-1">
          <button onClick={() => switchMode("studio")} className={`${pill(!camMode)} flex-1`}>Studio view</button>
          <button onClick={() => switchMode("camera")} className={`${pill(camMode)} flex-1`}>Camera view</button>
        </div>

        <section className="space-y-2">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Lighting setup</h2>
          <div className="flex flex-wrap gap-1">
            {Object.entries(PRESETS).map(([k, p]) => (
              <button key={k} onClick={() => applyPreset(k)} className={`${pill(preset === k)} border border-white/10`}>
                {p.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] leading-snug text-white/40">
            {preset ? PRESETS[preset].blurb : "Custom setup."}
          </p>
        </section>

        <section className="space-y-3">
          <div className="flex gap-1 rounded-xl bg-white/5 p-1">
            {(Object.keys(lights) as LightId[]).map((id) => (
              <button
                key={id}
                onClick={() => setSel(id)}
                className={`${pill(sel === id)} flex flex-1 items-center justify-center gap-1.5`}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: lights[id].accent }} />
                {lights[id].label}
              </button>
            ))}
          </div>
          <label className="flex items-center justify-between text-[11px] text-white/70">
            {L.label} light on
            <input type="checkbox" checked={L.on} onChange={(e) => patch(sel, { on: e.target.checked })} className="accent-white" />
          </label>
          <div className="flex gap-1 rounded-xl bg-white/5 p-1">
            {SHAPES.map((s) => (
              <button key={s.key} onClick={() => patch(sel, { shape: s.key })} className={`${pill(L.shape === s.key)} flex-1`}>
                {s.label}
              </button>
            ))}
          </div>
          <Slider label="Power" value={L.intensity} min={0} max={40} step={0.5} onChange={(v) => patch(sel, { intensity: v })} />
          <Slider label="Colour temperature" value={L.temp} min={2500} max={9000} step={100} onChange={(v) => patch(sel, { temp: v })} fmt={(v) => `${v} K`} />
          <Slider label="Softbox size" value={L.size} min={0.6} max={3.2} step={0.1} onChange={(v) => patch(sel, { size: v })} fmt={(v) => `${v.toFixed(1)} m`} />
          <Slider label="Height" value={L.pos[1]} min={0.4} max={3.6} step={0.1} onChange={(v) => patch(sel, { pos: [L.pos[0], v, L.pos[2]] as Vec3 })} fmt={(v) => `${v.toFixed(1)} m`} />
        </section>

        <section className="space-y-2">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Set</h2>
          <div className="flex flex-wrap gap-1.5">
            {BACKDROPS.map((b) => (
              <button
                key={b.name}
                title={b.name}
                aria-label={b.name}
                onClick={() => setBackdrop(b.color)}
                className={`h-6 w-6 rounded-full border-2 ${backdrop === b.color ? "border-white" : "border-white/15"}`}
                style={{ background: b.color }}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] text-white/70">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={props} onChange={(e) => setProps(e.target.checked)} className="accent-white" /> Props
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={spin} onChange={(e) => setSpin(e.target.checked)} className="accent-white" /> Turntable
            </label>
            <label className="flex items-center gap-1.5" title="Black cards beside the bottle give dark glass with bright edge lines">
              <input type="checkbox" checked={flags} onChange={(e) => { setFlags(e.target.checked); setPreset(null); }} className="accent-white" /> Black cards
            </label>
          </div>
        </section>

        {!camMode ? (
          <section className="space-y-2">
            <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Walk the studio</h2>
            <div className="flex flex-wrap gap-1">
              {VIEWS.map((v) => (
                <button key={v.key} onClick={() => goView(v.key)} className={`${pill(!tour && viewKey === v.key)} border border-white/10`}>
                  {v.label}
                </button>
              ))}
              <button onClick={() => setTour((t) => !t)} className={`${pill(tour)} border border-white/10`}>
                {tour ? "Stop tour" : "Auto tour"}
              </button>
            </div>
            <p className="text-[11px] leading-snug text-white/40">
              Drag to orbit, right-drag to pan, scroll to move in. Rise above the ceiling for a plan view.
            </p>
          </section>
        ) : (
          <section className="space-y-3">
            <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Shots</h2>
            <div className="flex flex-wrap gap-1">
              {SHOTS.map((s) => (
                <button key={s.key} onClick={() => goShot(s.key)} className={`${pill(shot === s.key)} border border-white/10`}>
                  {s.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] leading-snug text-white/40">
              {shot ? SHOTS.find((s) => s.key === shot)!.blurb : "Custom camera position."}
            </p>
            <Slider label="Angle around the set" value={pose.az} min={-95} max={95} step={1} onChange={(v) => setPoseField({ az: v })} fmt={(v) => `${v.toFixed(0)}°`} />
            <Slider label="Lens height" value={pose.h} min={0.2} max={4.4} step={0.05} onChange={(v) => setPoseField({ h: v })} fmt={(v) => `${v.toFixed(2)} m`} />
            <Slider label="Distance" value={pose.dist} min={0.4} max={9} step={0.1} onChange={(v) => setPoseField({ dist: v })} fmt={(v) => `${v.toFixed(1)} m`} />
            <label className="flex items-center justify-between text-[11px] text-white/70">
              Slow sweep
              <input type="checkbox" checked={sweep} onChange={(e) => setSweep(e.target.checked)} className="accent-white" />
            </label>
          </section>
        )}

        <section className="space-y-3">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Exposure and lens</h2>
          <Slider label="Exposure" value={ev} min={-2} max={2} step={0.1} onChange={setEv} fmt={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)} EV`} />
          <Slider label="Focal length" value={focal} min={24} max={135} step={1} onChange={(v) => setPoseField({ focal: v })} fmt={(v) => `${Math.round(v)} mm`} />
          <Slider label="Aperture" value={aperture} min={1.4} max={16} step={0.1} onChange={(v) => setPoseField({ aperture: v })} fmt={(v) => `f/${v.toFixed(1)}`} />
          <div className="flex gap-1 rounded-xl bg-white/5 p-1">
            {(Object.keys(ASPECTS) as Aspect[]).map((a) => (
              <button key={a} onClick={() => setAspect(a)} className={`${pill(aspect === a)} flex-1`}>{a}</button>
            ))}
          </div>
          <div>
            <div className="mb-1 text-[11px] text-white/60">Quality</div>
            <div className="flex gap-1 rounded-xl bg-white/5 p-1">
              {(["fast", "high"] as Quality[]).map((q) => (
                <button key={q} onClick={() => setQuality(q)} className={`${pill(quality === q)} flex-1 capitalize`}>{q}</button>
              ))}
            </div>
            <p className="mt-1 text-[11px] leading-snug text-white/40">
              High adds the mirror turntable (Camera view), bloom and antialiasing. Switch to Fast if it stutters.
            </p>
          </div>
          {!camMode && (
            <p className="text-[11px] leading-snug text-white/40">
              Focus, depth of field, grain and the viewfinder show in Camera view.
            </p>
          )}
        </section>

        <p className="mt-auto border-t border-white/10 pt-3 text-[11px] leading-snug text-white/30">
          Procedural bottle and set. The brand on the label is made up.
          <span className="sr-only">
            {" "}On the back wall, left of the cyc: {GHANA_FLAG_DESCRIPTION}. On the right wall: {US_FLAG_DESCRIPTION}.
          </span>
        </p>
      </div>

      {camMode && (
        <button
          onClick={capture}
          className="absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full border border-white/30 bg-white px-6 py-3 text-sm font-medium text-black shadow-xl transition hover:scale-105 active:scale-95"
        >
          Capture PNG
        </button>
      )}

      {!panelOpen && (
        <button
          ref={showBtn}
          type="button"
          onClick={() => togglePanel(true)}
          aria-controls="studio-panel"
          aria-expanded={panelOpen}
          className="absolute left-4 top-4 flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/45 py-2 pl-2.5 pr-3 text-xs text-white/80 backdrop-blur-xl transition hover:bg-black/60 hover:text-white"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Show controls
        </button>
      )}

      <Diagram lights={lights} sel={sel} onSelect={setSel} camMode={camMode} pose={pose} />

      {PerfOverlay && (
        <Suspense fallback={null}>
          <PerfOverlay />
        </Suspense>
      )}
    </div>
  );
}

/* Top-down floor plan of the whole studio, the kind photographers sketch. */
function Diagram({
  lights, sel, onSelect, camMode, pose,
}: {
  lights: Record<LightId, LightCfg>;
  sel: LightId;
  onSelect: (id: LightId) => void;
  camMode: boolean;
  pose: CamPose;
}) {
  const S = 200;
  const s = S / 26; // px per world unit: the room is 24 m wide
  const c = S / 2;
  const X = (x: number) => c + x * s;
  const Z = (z: number) => c + (z - 5) * s;
  const [cx, , cz] = poseToPos(pose);
  const hfov = 2 * Math.atan(18 / pose.focal);
  const reach = Math.hypot(cx, cz) * s;
  return (
    <div className="absolute bottom-4 right-4 rounded-2xl border border-white/10 bg-black/45 p-2 backdrop-blur-xl max-md:hidden">
      <svg width={S} height={S * 0.72} viewBox={`0 ${S * 0.14} ${S} ${S * 0.72}`} className="block">
        <rect x={X(ROOM.x0)} y={Z(ROOM.z0)} width={(ROOM.x1 - ROOM.x0) * s} height={(ROOM.z1 - ROOM.z0) * s} fill="#ffffff08" stroke="#ffffff30" />
        {/* windows, roll-up door, tether desk */}
        <line x1={X(ROOM.x0)} y1={Z(-1.7)} x2={X(ROOM.x0)} y2={Z(12.5)} stroke="#9fbbe0" strokeWidth={3} strokeOpacity={0.55} />
        <line x1={X(ROOM.x1)} y1={Z(3)} x2={X(ROOM.x1)} y2={Z(7.4)} stroke="#ffffff55" strokeWidth={3} />
        <rect x={X(6.5)} y={Z(2.9)} width={0.8 * s} height={1.9 * s} fill="#ffffff22" stroke="#ffffff44" />
        <text x={X(6.9)} y={Z(2.9) - 3} textAnchor="middle" fontSize="7" fill="#ffffff66">tether</text>
        {/* the cyc */}
        <rect x={X(-4.5)} y={Z(-3)} width={9 * s} height={12 * s} fill={`#ffffff10`} stroke="#ffffff25" />
        <text x={X(-4.3)} y={Z(-3) + 9} fontSize="8" fill="#ffffff66">cyc</text>
        <circle cx={X(0)} cy={Z(0)} r={1.15 * s} fill="none" stroke="#ffffff33" />
        <circle cx={X(0)} cy={Z(0)} r={0.47 * s} fill="#ffffff55" />
        <g transform={`translate(${X(cx)}, ${Z(cz)}) rotate(${-pose.az})`} opacity={camMode ? 1 : 0.6}>
          <path d={`M0 0 L${-Math.tan(hfov / 2) * reach} ${-reach} L${Math.tan(hfov / 2) * reach} ${-reach} Z`} fill="#ffffff" fillOpacity={0.07} />
          <path d="M0 -6 L6 5 L-6 5 Z" fill="#ffffff" />
        </g>
        {(Object.keys(lights) as LightId[]).map((id) => {
          const l = lights[id];
          const [x, , z] = l.pos;
          const [pw] = panelDims(l.shape, l.size);
          const theta = (Math.atan2(x, -z) * 180) / Math.PI; // rotate so the front edge faces the subject
          return (
            <g key={id} onClick={() => onSelect(id)} className="cursor-pointer" opacity={l.on ? 1 : 0.3}>
              <line x1={X(x)} y1={Z(z)} x2={X(0)} y2={Z(0)} stroke={l.accent} strokeOpacity={sel === id ? 0.7 : 0.25} strokeDasharray="3 3" />
              <g transform={`translate(${X(x)}, ${Z(z)}) rotate(${theta})`}>
                <rect x={-pw * s * 0.5} y={-3} width={pw * s} height={6} rx={2} fill={l.accent} stroke={sel === id ? "#fff" : "none"} strokeWidth={1.5} />
              </g>
              <text x={X(x)} y={Z(z) - 9} textAnchor="middle" fontSize="9" fill={l.accent}>{l.label[0]}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
