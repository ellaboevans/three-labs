"use client";

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Vector3, type PerspectiveCamera as PerspectiveCameraImpl } from "three";
import {
  ContactShadows,
  Environment,
  Lightformer,
  OrbitControls,
  PerspectiveCamera,
} from "@react-three/drei";
import { Bloom, DepthOfField, EffectComposer, Noise, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode, type DepthOfFieldEffect } from "postprocessing";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import {
  BACKDROPS,
  PRESETS,
  panelDims,
  type BoxShape,
  type LightCfg,
  type LightId,
} from "@/studio/lights";
import { EnvContext, useStudioEnv } from "@/studio/envmap";
import { registerDriver, useAblations } from "@/studio/perf/bridge";
import { GHANA_FLAG_DESCRIPTION, US_FLAG_DESCRIPTION } from "@/studio/identity";
import { SoftBox } from "@/studio/softbox";
import { Subject } from "@/studio/subject";
import {
  BOTTLE_LIQUIDS,
  BOTTLE_TINTS,
  frameOf,
  GEMS,
  importMaxHeightCm,
  PICTURE_MATERIALS,
  pictureAspect,
  PRESET_IDS,
  PRESET_NAMES,
  productOf,
  RING_METALS,
  RUNG_INFO,
  WATCH_DIALS,
  WATCH_METALS,
  WATCH_STRAPS,
} from "@/studio/products/catalog";
import { useImportedModel } from "@/studio/products/Imported";
import { importFile, modelEntry, pruneImports } from "@/studio/products/importModel";
import { PictureEditor, type EditorSession } from "@/studio/products/picture/PictureEditor";
import { usePicture } from "@/studio/products/picture/PictureMesh";
import { openPicture, pictureEntry, prunePictures, readPictureFiles } from "@/studio/products/picture/pictureModel";
import { download, exportPicture } from "@/studio/products/picture/exportProduct";
import { sniff } from "@/studio/products/picture/files";
import { fullMask, maskFromAlpha } from "@/studio/products/picture/raster";
import { Backdrop, CameraModel, Flags, Props } from "@/studio/set";
import { Ceiling, Room, SetDressing } from "@/studio/room";
import {
  focusDistance,
  poseToPos,
  ROOM,
  SHOTS,
  STUDIO_FOV,
  VIEWS,
  lerp,
  type CamPose,
  type RoomView,
} from "@/studio/shots";
import { ASPECTS, LIGHT_IDS, defaultDoc, lightCfg, type Aspect, type Command, type StudioDoc } from "@/studio/doc";
import { useStudio, type StudioStore } from "@/studio/store";
import { RoomContext, type RoomAssets, type RoomValue } from "@/studio/roomLight";
import { MOOD_SPECS } from "@/studio/mood";
import { QUALITY_SETTINGS, TIERS, type QualitySetting } from "@/studio/quality";
import { setBackgroundBlurSmall } from "@/studio/dof";
import { QualityDirector, useQuality } from "@/studio/qualityRuntime";
import { encodeShare, SHARE_PARAM } from "@/studio/share";
import type { DynamicScene } from "@/studio/walk/proxies";
import type { WalkKind, WalkStatus } from "@/studio/walk/WalkMode";
import { MissingProduct } from "@/studio/products/MissingProduct";

// First-person walking (PHASES "Phase 5"): loaded the first time the user walks, with Rapier.
const WalkMode = lazy(() => import("@/studio/walk/WalkMode"));

// Dev-only measurement tools (PRD-002 R1, R2). The condition is a build-time constant,
// so production builds drop both imports and never emit the chunks.
const PerfProbe = process.env.NODE_ENV === "development" ? lazy(() => import("@/studio/perf/PerfProbe")) : null;
// Dev-only: renders objects to transparent PNGs for the picture test set (ADR-006 §10).
const CaptureProbe = process.env.NODE_ENV === "development" ? lazy(() => import("@/studio/perf/CaptureProbe")) : null;
// Dev-only: bakes the room's lightmaps (ADR-002). `npm run bake` drives it.
const BakeProbe = process.env.NODE_ENV === "development" ? lazy(() => import("@/studio/bake/BakeProbe")) : null;
const PerfOverlay = process.env.NODE_ENV === "development" ? lazy(() => import("@/studio/perf/PerfOverlay")) : null;

// RectAreaLight needs its LTC lookup tables registered once, before first compile.
RectAreaLightUniformsLib.init();

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const viewOf = (key: string): RoomView => VIEWS.find((v) => v.key === key) ?? VIEWS[0];
const samePose = (a: CamPose, b: CamPose) =>
  a.az === b.az && a.h === b.h && a.dist === b.dist && a.focal === b.focal && a.aperture === b.aperture && a.ty === b.ty;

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
  const invalidate = useThree((s) => s.invalidate);
  const flying = useRef(false);
  const a = useRef(new Vector3());
  const b = useRef(new Vector3());

  useEffect(() => {
    if (dest) {
      flying.current = true;
      invalidate();
    }
  }, [dest, invalidate]);
  useEffect(() => {
    if (tour) invalidate();
  }, [tour, invalidate]);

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
      state.invalidate(); // on-demand canvas: the tour needs every frame
    } else if (flying.current && dest) {
      // dt is clamped: after an idle spell the first delta can be seconds long.
      const k = 1 - Math.exp(-Math.min(dt, 0.1) * 3.5);
      a.current.set(...dest.view.pos);
      b.current.set(...dest.view.target);
      cam.position.lerp(a.current, k);
      c.target.lerp(b.current, k);
      c.update();
      if (cam.position.distanceTo(a.current) < 0.03) flying.current = false;
      else state.invalidate();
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
  doc, room, lights, sel, pose, start, dest, tour, dragging, walking,
  onSelect, onMove, onDrag, onTourStop, onWalkStatus, onWalkPaused,
}: {
  doc: StudioDoc;
  /** The session's room: its mood and that mood's lightmap. */
  room: RoomAssets;
  /** The document's lights with any drag in progress applied. */
  lights: Record<LightId, LightCfg>;
  sel: LightId;
  /** The pose being shown (it glides between shots). */
  pose: CamPose;
  start: RoomView;
  dest: { id: number; view: RoomView } | null;
  tour: boolean;
  dragging: boolean;
  /** First-person walking in Studio view, or null. */
  walking: WalkKind | null;
  onSelect: (id: LightId) => void;
  onMove: (id: LightId, x: number, z: number) => void;
  onDrag: (id: LightId, d: boolean) => void;
  onTourStop: () => void;
  onWalkStatus: (s: WalkStatus) => void;
  onWalkPaused: (paused: boolean) => void;
}) {
  const camMode = doc.camera.mode === "camera";
  const walk = !camMode ? walking : null;
  // what the scene document puts in the walker's way (its proxies follow these)
  const walkScene = useMemo<DynamicScene>(
    () => ({ lights: LIGHT_IDS.map((id) => lights[id]), pose: doc.camera.pose, cards: doc.set.cards, props: doc.set.props }),
    [lights, doc.camera.pose, doc.set.cards, doc.set.props],
  );
  const { spec } = useQuality();
  const exposure = 2 ** doc.camera.ev;
  const { focal, aperture } = pose;
  const vfov = (2 * Math.atan(12 / focal) * 180) / Math.PI; // 24 mm sensor height
  // focus on the front of the label (about a bottle radius toward the camera), not the bottle's axis
  const subject = doc.subject;
  const productFrame = frameOf(productOf(subject));
  const focusDist = focusDistance(pose, productFrame.focus);
  // An import appears a moment after it is chosen; the baked contact shadow must wait for it.
  const imported = useImportedModel(subject.id === "import" ? subject.import : null);
  const pictured = usePicture(subject.id === "picture" ? subject.picture : null);
  const pic = subject.picture;
  const shadowKey = `${subject.id}:${subject.import?.key ?? ""}:${subject.import?.heightCm ?? ""}:${imported?.status ?? ""}:${pic ? `${pic.key}:${pic.rung}:${pic.heightCm}:${pic.thicknessMm}` : ""}:${pictured?.status ?? ""}`;
  // Re-bake without re-creating: the contact shadow draws while it has drawn fewer than `frames`
  // frames, so one more allowed frame is one more bake. (Re-mounting it leaked its buffers: 4.3 MB a switch.)
  const [shadowBake, setShadowBake] = useState({ key: shadowKey, frames: 1 });
  if (shadowBake.key !== shadowKey) setShadowBake({ key: shadowKey, frames: shadowBake.frames + 1 });
  const bokeh = clamp((16 * (focal / 50)) / aperture, 0, 16);
  const focusRange = 0.5 + aperture * 0.22;

  // Bake what the glossy things reflect: the actual softboxes, backdrop and cards.
  const map = useStudioEnv(lights, doc.backdrop.color, doc.set.cards, { size: spec.envSize, dragging, mood: room.mood });
  const env = useMemo(() => ({ map, exposure }), [map, exposure]);

  const mood = MOOD_SPECS[room.mood];
  const roomValue = useMemo<RoomValue>(() => ({ ...room, spec: MOOD_SPECS[room.mood] }), [room]);
  // Costs the dev perf harness has switched off; always none outside development.
  const ab = useAblations();

  // Heavy effects belong to Camera view, and to the tiers that allow them (RULES 21).
  const fx = spec.camera;
  const transmission = camMode && fx.transmission;
  const mirror = camMode && fx.mirror && !ab.mirror;
  const dof = camMode && fx.dof && !ab.dof;
  const bloom = camMode && fx.bloom && !ab.bloom;
  // Medium and Low draw depth of field's background blur at half size (dof.ts). A callback ref, not
  // an effect: the library makes a new effect object whenever the active camera changes (every
  // Studio↔Camera switch), and each one has to be told. The buffer changes size, so ask for a frame
  // afterwards: the canvas draws on demand (RULES 23).
  const dofSmall = fx.dofBackground === "half" && !ab.dofFull;
  const invalidateFrame = useThree((s) => s.invalidate);
  const dofRef = useCallback(
    (effect: DepthOfFieldEffect | null) => {
      if (!effect) return;
      setBackgroundBlurSmall(effect, dofSmall);
      invalidateFrame();
    },
    [dofSmall, invalidateFrame],
  );

  // Both cameras stay mounted. three.js keeps a transmission buffer per camera object and never
  // frees it, so re-creating the camera on every mode switch leaked one buffer each time.
  const studioCam = useRef<PerspectiveCameraImpl>(null);
  useLayoutEffect(() => {
    if (!camMode) studioCam.current?.position.set(...start.pos);
  }, [camMode, start]);

  return (
    <RoomContext.Provider value={roomValue}>
    <EnvContext.Provider value={env}>
      <color attach="background" args={[mood.background]} />

      {/* walking widens the view to a natural eye; the same camera either way (RULES 23a) */}
      <PerspectiveCamera ref={studioCam} makeDefault={!camMode} fov={walk ? 70 : STUDIO_FOV} near={0.15} far={80} position={start.pos} />
      <PerspectiveCamera makeDefault={camMode} fov={vfov} near={0.1} far={80} position={poseToPos(pose)} />
      {camMode ? <CameraLook ty={pose.ty} /> : null}
      <OrbitControls
        key={`orbit-${camMode ? "camera" : "studio"}`}
        makeDefault
        enabled={!camMode && !dragging && !walk}
        target={start.target}
        minDistance={1.5}
        maxDistance={32}
        maxPolarAngle={Math.PI / 2 - 0.02}
      />
      {!camMode && !walk && <StudioRig dest={dest} tour={tour} onTourStop={onTourStop} />}
      {walk && (
        <Suspense fallback={null}>
          <WalkMode kind={walk} scene={walkScene} onStatus={onWalkStatus} onPaused={onWalkPaused} />
        </Suspense>
      )}
      <QualityDirector setting={doc.quality} context={camMode ? "camera" : "studio"} />

      {/* Fill light for everything that is not baked (products, props, stands): three soft panels,
          overhead, the window side and the far side, set by the mood. The room's own light is in
          the lightmap; there are no room lights, hemisphere or ambient light any more (ADR-002). */}
      <Environment resolution={256} frames={1} environmentIntensity={mood.fill.intensity * exposure}>
        <Lightformer form="rect" intensity={mood.fill.top} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[10, 10, 1]} />
        <Lightformer form="rect" intensity={mood.fill.windowSide} position={[-7, 2, 2]} rotation-y={Math.PI / 2} scale={[8, 4, 1]} />
        <Lightformer form="rect" intensity={mood.fill.farSide} position={[7, 2, 2]} rotation-y={-Math.PI / 2} scale={[8, 4, 1]} />
      </Environment>

      <Room />
      <Ceiling />
      <SetDressing lights={lights} />
      <Backdrop color={doc.backdrop.color} />
      <Subject subject={subject} spin={subject.spin} mirror={mirror} mirrorSize={fx.mirrorSize} transmission={transmission} />
      {/* a product the setup names but this device does not have (a shared link): shown as missing */}
      <MissingProduct subject={subject} importStatus={imported?.status ?? null} pictureStatus={pictured?.status ?? null} />
      {doc.set.props && <Props />}
      <Flags visible={doc.set.cards && !camMode} />
      {!camMode && <CameraModel pose={pose} />}
      {/* baked once per product: the subject and props are static, and re-rendering this every frame is wasted work */}
      <ContactShadows position={[0, 0.082, 0]} opacity={0.4} scale={3.2} blur={2.2} far={1.2} resolution={512} frames={shadowBake.frames} />

      {LIGHT_IDS.map((id) => (
        <SoftBox
          key={id}
          cfg={lights[id]}
          selected={sel === id}
          gizmo={!camMode}
          exposure={exposure}
          shadow={id === "key"}
          shadowMapSize={spec.shadowMapSize}
          onSelect={() => onSelect(id)}
          onMove={(x, z) => onMove(id, x, z)}
          onDrag={(d) => onDrag(id, d)}
        />
      ))}

      {PerfProbe && (
        <Suspense fallback={null}>
          <PerfProbe />
          {CaptureProbe && <CaptureProbe />}
          {BakeProbe && <BakeProbe />}
        </Suspense>
      )}

      <EffectComposer multisampling={spec.msaa}>
        {dof ? <DepthOfField ref={dofRef} focusDistance={focusDist} focusRange={focusRange} bokehScale={bokeh} /> : <></>}
        {bloom ? <Bloom intensity={0.3} luminanceThreshold={1.2} luminanceSmoothing={0.2} mipmapBlur /> : <></>}
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        {camMode ? <Vignette offset={0.28} darkness={0.55} /> : <></>}
        {camMode ? <Noise opacity={0.045} blendFunction={BlendFunction.SOFT_LIGHT} /> : <></>}
      </EffectComposer>
    </EnvContext.Provider>
    </RoomContext.Provider>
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

/** A row of colour swatches. */
function Swatches({ label, options, value, onPick }: { label: string; options: { name: string; color: string }[]; value: string; onPick: (color: string) => void }) {
  return (
    <div className="text-[11px] text-white/60">
      {label}
      <div className="mt-1 flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.name}
            type="button"
            title={o.name}
            aria-label={`${label}: ${o.name}`}
            aria-pressed={value === o.color}
            onClick={() => onPick(o.color)}
            className={`h-5 w-5 rounded-full border-2 ${value === o.color ? "border-white" : "border-white/15"}`}
            style={{ background: o.color }}
          />
        ))}
      </div>
    </div>
  );
}

/** A row of named options. */
function Choice<T extends string>({ label, options, value, onPick }: { label: string; options: readonly T[]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="text-[11px] text-white/60">
      {label}
      <div className="mt-1 flex gap-1 rounded-xl bg-white/5 p-1">
        {options.map((o) => (
          <button key={o} type="button" aria-pressed={value === o} onClick={() => onPick(o)} className={`${pill(value === o)} flex-1 capitalize`}>
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}

const SHAPES: { key: BoxShape; label: string }[] = [
  { key: "rect", label: "Rectangle" },
  { key: "strip", label: "Strip" },
  { key: "octa", label: "Octa" },
];

const QUALITY_LABEL: Record<QualitySetting, string> = { auto: "Auto", low: "Low", medium: "Medium", high: "High", cinema: "Cinema" };

/**
 * The studio, once a mood has been chosen and its room loaded (`StudioApp` does both).
 * The scene document lives in the store (ADR-004). Everything else here is UI state.
 */
export default function StudioScene({ store, room }: { store: StudioStore; room: RoomAssets }) {
  const st = useStudio(store);
  const doc = st.history.present;
  const quality = useQuality();

  const [sel, setSel] = useState<LightId>("key");
  const [dragging, setDragging] = useState(false);
  const [sweep, setSweep] = useState(false);
  const [tour, setTour] = useState(false);
  const [flash, setFlash] = useState(false);
  const [dest, setDest] = useState<{ id: number; view: RoomView } | null>(null);
  // First-person walking (UI state, not in the document): who is walking, whether the mouse is captured.
  const [walking, setWalking] = useState<WalkKind | null>(null);
  const [walkPaused, setWalkPaused] = useState(false);
  const [walkStatus, setWalkStatus] = useState<WalkStatus>({ ready: false, error: null });
  /** Where the Studio-view camera starts when entering Studio view. */
  const [start, setStart] = useState<RoomView>(() => viewOf(doc.camera.view));

  // The pose on screen. It follows the document's pose: gliding for shots and undo or redo,
  // at once for sliders. The slow sweep moves it without touching the document until it stops.
  const [pose, setShownPose] = useState<CamPose>(doc.camera.pose);
  const poseRef = useRef<CamPose>(doc.camera.pose);
  const tween = useRef(0);
  const showPose = (p: CamPose) => {
    poseRef.current = p;
    setShownPose(p);
  };
  const glideTo = (to: CamPose) => {
    const from = poseRef.current;
    const dAz = ((to.az - from.az + 540) % 360) - 180;
    let t0 = -1;
    cancelAnimationFrame(tween.current);
    const step = (now: number) => {
      if (t0 < 0) t0 = now;
      const t = Math.min(1, (now - t0) / 950);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      showPose(
        t >= 1
          ? to
          : {
              az: from.az + dAz * e,
              h: lerp(from.h, to.h, e),
              dist: lerp(from.dist, to.dist, e),
              focal: lerp(from.focal, to.focal, e),
              aperture: lerp(from.aperture, to.aperture, e),
              ty: lerp(from.ty, to.ty, e),
            },
      );
      if (t < 1) tween.current = requestAnimationFrame(step);
    };
    tween.current = requestAnimationFrame(step);
  };

  const viewSeq = useRef(0);
  /** After any change to the document: move the camera to match it. */
  const follow = (before: StudioDoc, glide: boolean) => {
    const after = store.get().history.present;
    if (!samePose(after.camera.pose, poseRef.current)) {
      if (glide) glideTo(after.camera.pose);
      else {
        cancelAnimationFrame(tween.current);
        showPose(after.camera.pose);
      }
    }
    if (after.camera.mode !== before.camera.mode && after.camera.mode === "studio") {
      setStart(viewOf(after.camera.view));
      setDest(null);
    } else if (after.camera.view !== before.camera.view && after.camera.mode === "studio") {
      viewSeq.current += 1;
      setDest({ id: viewSeq.current, view: viewOf(after.camera.view) });
    }
    if (after.camera.mode !== before.camera.mode) {
      setTour(false);
      setWalking(null); // walking is a Studio-view thing
    }
  };
  const act = (cmd: Command) => {
    const before = store.get().history.present;
    if (cmd.type === "goShot" || cmd.type === "setPose") setSweep(false);
    if (cmd.type === "setView") {
      setTour(false);
      setWalking(null);
    }
    store.dispatch(cmd);
    follow(before, cmd.type === "goShot" || cmd.type === "setProduct" || cmd.type === "setImport" || cmd.type === "setPicture");
  };

  // Importing a model: local only (PRD-005 R8, R9). Ephemeral UI state; the result is a command.
  const fileInput = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState<{ busy: boolean; error: string | null; notes: string[] }>({ busy: false, error: null, notes: [] });
  const [dropping, setDropping] = useState(false);
  // A product from a picture (PRD-005 R1–R7): opened here, edited in the editor, placed by command.
  const pictureInput = useRef<HTMLInputElement>(null);
  const [editor, setEditor] = useState<EditorSession | null>(null);
  const [pictureMsg, setPictureMsg] = useState<{ busy: boolean; error: string | null; notes: string[] }>({ busy: false, error: null, notes: [] });
  const onPicture = async (file: File | undefined | null) => {
    if (!file || pictureMsg.busy) return;
    setPictureMsg({ busy: true, error: null, notes: [] });
    const r = await openPicture(file);
    if (!r.ok) {
      setPictureMsg({ busy: false, error: r.error, notes: [] });
      return;
    }
    setPictureMsg({ busy: false, error: null, notes: [] });
    setEditor({
      name: r.name,
      original: r.original,
      startMask: r.hadCutout ? maskFromAlpha(r.original) : fullMask(r.original),
      hadCutout: r.hadCutout,
      notes: r.reduced ? [`Reduced from ${r.sourceSize[0]} × ${r.sourceSize[1]} to ${r.original.width} × ${r.original.height} pixels to work on.`] : [],
    });
  };
  const editCutout = async () => {
    const p = store.get().history.present.subject.picture;
    if (!p) return;
    const files = await readPictureFiles(p.key);
    if (!files) {
      setPictureMsg({ busy: false, error: `"${p.name}" is no longer stored on this device. Upload the picture again.`, notes: [] });
      return;
    }
    const [o, c] = await Promise.all([openPicture(new File([files.original], "original.png")), openPicture(new File([files.cutout], "cutout.png"))]);
    if (!o.ok || !c.ok) {
      setPictureMsg({ busy: false, error: !o.ok ? o.error : !c.ok ? c.error : "", notes: [] });
      return;
    }
    setEditor({ name: p.name, original: o.original, startMask: maskFromAlpha(c.original), hadCutout: o.hadCutout, notes: [], current: p });
  };
  const exportProduct = async () => {
    const p = store.get().history.present.subject.picture;
    const entry = p ? pictureEntry(p.key) : null;
    if (!p || entry?.status !== "ready") return;
    setPictureMsg({ busy: true, error: null, notes: [] });
    const r = await exportPicture(entry.picture, p);
    if (r.ok) {
      download(r.blob, r.fileName);
      setPictureMsg({ busy: false, error: null, notes: [`Exported ${r.fileName} (${(r.blob.size / 1024).toFixed(0)} KB) to your downloads.`] });
    } else setPictureMsg({ busy: false, error: r.error, notes: [] });
  };
  /** Pictures go to the editor, everything else to the 3D-model import. */
  const onAnyFile = async (file: File | undefined | null) => {
    if (!file) return;
    const kind = sniff(new Uint8Array(await file.slice(0, 512).arrayBuffer()));
    if (kind === "png" || kind === "jpeg" || kind === "webp" || kind === "gif" || kind === "svg" || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name)) void onPicture(file);
    else void onFile(file);
  };
  const onFile = async (file: File | undefined | null) => {
    if (!file || importing.busy) return;
    // Restoring a model the setup names but this device lacks (a shared link): keep the setup's height.
    const restoring = missingImport();
    setImporting({ busy: true, error: null, notes: [] });
    const r = await importFile(file);
    if (r.ok) {
      act({ type: "setImport", ref: restoring ? { ...r.ref, heightCm: restoring.heightCm } : r.ref });
      const notes = restoring ? [...r.notes, r.ref.key === restoring.key ? `Restored “${restoring.name}”: the same file the setup was made with.` : `Put in place of “${restoring.name}” at the setup's height. It is not the same file, so it may differ from what was shared.`] : r.notes;
      setImporting({ busy: false, error: null, notes });
    } else setImporting({ busy: false, error: r.error, notes: [] });
  };
  /** The setup's imported model, if this device does not have it. */
  const missingImport = () => {
    const sub = store.get().history.present.subject;
    return sub.id === "import" && sub.import && modelEntry(sub.import.key)?.status === "missing" ? sub.import : null;
  };
  const missingPicture = () => {
    const sub = store.get().history.present.subject;
    return sub.id === "picture" && sub.picture && pictureEntry(sub.picture.key)?.status === "missing" ? sub.picture : null;
  };
  // Stored imports the setup no longer refers to are removed when the studio opens. The setup kept
  // aside when a shared link was opened still counts: its products must be there to put it back.
  useEffect(() => {
    const { history, beforeShare } = store.get();
    const subs = [history.present.subject, ...(beforeShare ? [beforeShare.subject] : [])];
    void pruneImports(subs.flatMap((sub) => (sub.import ? [sub.import.key] : [])));
    void prunePictures(subs.flatMap((sub) => (sub.picture ? [sub.picture.key] : [])));
  }, [store]);
  const undo = () => {
    const before = store.get().history.present;
    setSweep(false);
    store.undo();
    follow(before, true);
  };
  const redo = () => {
    const before = store.get().history.present;
    setSweep(false);
    store.redo();
    follow(before, true);
  };
  /** Back to the entry screen (PRD-001 R13): the setup is written to this device, then the room reloads. */
  const changeMood = () => {
    store.prepareMoodChange();
    window.location.reload();
  };
  const putBackOwnSetup = () => {
    const before = store.get().history.present;
    setSweep(false);
    store.restoreBeforeShare();
    store.dismissShareNotice();
    follow(before, true);
  };

  // Share link (ADR-004 "Share links as built"): the setup in the address's fragment. Ephemeral UI state.
  const [share, setShare] = useState<{ url: string; copied: boolean } | null>(null);
  const makeShareLink = async () => {
    const code = await encodeShare(store.get().history.present);
    const url = `${window.location.origin}${window.location.pathname}#${SHARE_PARAM}=${code}`;
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      /* clipboard refused: the link is shown to copy by hand */
    }
    setShare({ url, copied });
  };

  // Walking: the mouse is captured on the canvas (pointer lock) in the click that starts it.
  const canvasEl = () => box.current?.querySelector("canvas") ?? null;
  const captureMouse = () => {
    const c = canvasEl();
    if (!c) return;
    try {
      const r = c.requestPointerLock() as unknown as Promise<void> | undefined;
      r?.catch?.(() => setWalkPaused(true));
    } catch {
      setWalkPaused(true);
    }
  };
  const startWalk = () => {
    setTour(false);
    setDest(null);
    setWalkStatus({ ready: false, error: null });
    setWalkPaused(false);
    setWalking("user");
    captureMouse();
  };
  const stopWalk = () => {
    setWalking(null);
    setWalkPaused(false);
    if (document.pointerLockElement) document.exitPointerLock();
  };
  // Esc pauses (the browser releases the mouse); a second Esc stops walking.
  useEffect(() => {
    if (walking !== "user" || !walkPaused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setWalking(null);
      setWalkPaused(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [walking, walkPaused]);

  const reset = () => {
    const before = store.get().history.present;
    setSweep(false);
    store.replace({ ...defaultDoc(), quality: before.quality }, { undoable: true });
    follow(before, true);
  };

  // Keyboard undo and redo: Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z, Ctrl+Y.
  const keys = useRef({ undo, redo });
  useEffect(() => {
    keys.current = { undo, redo };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === "text") || el?.isContentEditable) return;
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) keys.current.undo();
      else if ((k === "z" && e.shiftKey) || (k === "y" && e.ctrlKey)) keys.current.redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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

  // Lets the dev perf harness load a fixed scene document. Nothing registers outside development.
  const harness = useRef({ store, showPose, setStart });
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    return registerDriver({
      apply: (d) => {
        const h = harness.current;
        cancelAnimationFrame(tween.current);
        setSweep(false);
        setTour(false);
        setDest(null);
        setDragging(false);
        h.store.replace(d, { persist: false });
        h.showPose(d.camera.pose);
        h.setStart(viewOf(d.camera.view));
      },
      preview: (id, x, z) => harness.current.store.setPreview(id, x, z),
      setDragging,
      walk: (m) => setWalking(m),
    });
  }, []);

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
      setShownPose(next);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [sweep]);
  /** Stopping the sweep keeps the camera where it is: that becomes the document's pose. */
  const toggleSweep = (on: boolean) => {
    if (!on) {
      setSweep(false);
      const before = store.get().history.present;
      store.dispatch({ type: "setPose", patch: { az: Math.round(poseRef.current.az * 10) / 10 } });
      follow(before, false);
    } else setSweep(true);
  };

  // The lights as drawn: the document's, with a drag in progress applied on top.
  const lights = useMemo(() => {
    const out = {} as Record<LightId, LightCfg>;
    for (const id of LIGHT_IDS) {
      const l = lightCfg(id, doc.lights[id]);
      const p = st.preview[id];
      out[id] = p ? { ...l, pos: [p[0], l.pos[1], p[1]] } : l;
    }
    return out;
  }, [doc.lights, st.preview]);

  const onDrag = useCallback(
    (id: LightId, d: boolean) => {
      setDragging(d);
      if (!d) store.commitPreview(id); // one undo step per drag
    },
    [store],
  );
  const onMove = useCallback((id: LightId, x: number, z: number) => store.setPreview(id, x, z), [store]);
  const onTourStop = useCallback(() => setTour(false), []);

  const { focal, aperture } = pose;
  const { ev, aspect, shot } = doc.camera;
  const camMode = doc.camera.mode === "camera";
  const preset = doc.preset;

  // viewfinder frame, in CSS px
  const ratio = ASPECTS[aspect];
  let fh = size.h * 0.78;
  let fw = fh * ratio;
  if (fw > size.w * 0.86) {
    fw = size.w * 0.86;
    fh = fw / ratio;
  }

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

  const subject = doc.subject;
  const product = productOf(subject);
  const importEntry = useImportedModel(subject.import);
  const pictureEntryNow = usePicture(subject.picture);
  const L = lights[sel];
  const canUndo = st.history.past.length > 0;
  const canRedo = st.history.future.length > 0;
  const rung = quality.rung;
  const tierNote =
    doc.quality === "auto"
      ? `Auto is on ${TIERS[rung.tier].label} at ${rung.dpr}× resolution${quality.calibrating ? ", measuring" : ""}.`
      : `${TIERS[rung.tier].label} at ${rung.dpr}× resolution.`;

  return (
    <div
      ref={box}
      className="relative h-screen w-full overflow-hidden bg-neutral-950 text-white"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDropping(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(false);
        void onAnyFile(e.dataTransfer.files[0]);
      }}
    >
      <Canvas
        frameloop="demand"
        shadows="variance"
        // The canvas re-applies this on every render, so it must be the current rung's, not the first.
        dpr={quality.rung.dpr}
        camera={{ near: 0.15, far: 80 }}
        // No canvas antialiasing: post-processing draws the scene off-screen with its own MSAA and
        // only copies the result here, so canvas MSAA buffers were never used (about 140 MB at 2x).
        gl={{ preserveDrawingBuffer: true, antialias: false }}
      >
        <Stage
          doc={doc}
          room={room}
          lights={lights}
          sel={sel}
          pose={pose}
          start={start}
          dest={dest}
          tour={tour}
          dragging={dragging}
          walking={walking}
          onSelect={setSel}
          onMove={onMove}
          onDrag={onDrag}
          onTourStop={onTourStop}
          onWalkStatus={setWalkStatus}
          onWalkPaused={setWalkPaused}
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
        inert={!panelOpen || walking !== null}
        className={`absolute bottom-4 left-4 top-4 flex w-[19.5rem] max-w-[calc(100vw-2rem)] flex-col gap-4 overflow-y-auto rounded-2xl border border-white/10 bg-black/45 p-4 backdrop-blur-xl transition-[translate,opacity] duration-200 ease-out ${
          panelOpen && walking === null ? "" : "pointer-events-none -translate-x-[calc(100%+1.5rem)] opacity-0"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-base font-medium">Photo Studio</h1>
            <p className="mt-1 text-xs text-white/50">
              {camMode
                ? "Looking through the camera. Set the shot, then capture."
                : `Walk the studio. Drag a softbox on the floor to light the ${product.rung === "import" ? "model" : product.name.toLowerCase()}.`}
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
          <button onClick={() => act({ type: "setMode", mode: "studio" })} className={`${pill(!camMode)} flex-1`}>Studio view</button>
          <button onClick={() => act({ type: "setMode", mode: "camera" })} className={`${pill(camMode)} flex-1`}>Camera view</button>
        </div>

        <section className="space-y-2" aria-label="Product">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Product</h2>
          <div className="flex flex-wrap gap-1">
            {PRESET_IDS.map((id) => (
              <button key={id} onClick={() => act({ type: "setProduct", id })} aria-pressed={subject.id === id} className={`${pill(subject.id === id)} border border-white/10`}>
                {PRESET_NAMES[id]}
              </button>
            ))}
            {subject.import && (
              <button
                onClick={() => act({ type: "setProduct", id: "import" })}
                aria-pressed={subject.id === "import"}
                title={subject.import.name}
                className={`${pill(subject.id === "import")} max-w-[9rem] truncate border border-white/10`}
              >
                {subject.import.name}
              </button>
            )}
            {subject.picture && (
              <button
                onClick={() => act({ type: "setProduct", id: "picture" })}
                aria-pressed={subject.id === "picture"}
                title={subject.picture.name}
                className={`${pill(subject.id === "picture")} max-w-[9rem] truncate border border-white/10`}
              >
                {subject.picture.name}
              </button>
            )}
            <button type="button" onClick={() => pictureInput.current?.click()} disabled={pictureMsg.busy} className={`${pill(false)} border border-dashed border-white/25 disabled:opacity-40`}>
              {pictureMsg.busy ? "Opening…" : "From a picture…"}
            </button>
            <button type="button" onClick={() => fileInput.current?.click()} disabled={importing.busy} className={`${pill(false)} border border-dashed border-white/25 disabled:opacity-40`}>
              {importing.busy ? "Checking…" : "Import 3D model…"}
            </button>
          </div>
          <input
            ref={pictureInput}
            type="file"
            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            className="hidden"
            aria-label="Make a product from a picture on this device"
            onChange={(e) => {
              void onPicture(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            ref={fileInput}
            type="file"
            accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
            className="hidden"
            aria-label="Import a .glb or .gltf model from this device"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <p className="text-[11px] leading-snug text-white/50">
            <span className="mr-1.5 rounded border border-white/25 px-1 py-px text-[10px] uppercase tracking-wider text-white/75">{RUNG_INFO[product.rung].label}</span>
            {RUNG_INFO[product.rung].limits} Real height: {product.heightCm.toFixed(1)} cm.
          </p>
          {product.credit && <p className="rounded-lg border border-white/10 bg-white/5 p-2 text-[11px] leading-snug text-white/75">{product.credit}</p>}

          {subject.id === "bottle" && (
            <div className="space-y-2">
              <Slider label="Height" value={subject.bottle.heightCm} min={10.5} max={15} step={0.1} onChange={(v) => act({ type: "setBottle", patch: { heightCm: v } })} fmt={(v) => `${v.toFixed(1)} cm`} />
              <Slider label="Shoulder" value={subject.bottle.shoulder} min={0} max={1} step={0.05} onChange={(v) => act({ type: "setBottle", patch: { shoulder: v } })} fmt={(v) => (v < 0.35 ? "sloping" : v > 0.65 ? "square" : "classic")} />
              <Swatches label="Liquid" options={BOTTLE_LIQUIDS} value={subject.bottle.liquid} onPick={(c) => act({ type: "setBottle", patch: { liquid: c } })} />
              <Swatches label="Glass tint (seen in Camera view)" options={BOTTLE_TINTS} value={subject.bottle.tint} onPick={(c) => act({ type: "setBottle", patch: { tint: c } })} />
            </div>
          )}
          {subject.id === "watch" && (
            <div className="space-y-2">
              <Choice label="Case" options={WATCH_METALS} value={subject.watch.metal} onPick={(m) => act({ type: "setWatch", patch: { metal: m } })} />
              <Swatches label="Dial" options={WATCH_DIALS} value={subject.watch.dial} onPick={(c) => act({ type: "setWatch", patch: { dial: c } })} />
              <Swatches label="Strap" options={WATCH_STRAPS} value={subject.watch.strap} onPick={(c) => act({ type: "setWatch", patch: { strap: c } })} />
            </div>
          )}
          {subject.id === "ring" && (
            <div className="space-y-2">
              <Choice label="Metal" options={RING_METALS} value={subject.ring.metal} onPick={(m) => act({ type: "setRing", patch: { metal: m } })} />
              <Choice label="Stone" options={GEMS} value={subject.ring.gem} onPick={(g) => act({ type: "setRing", patch: { gem: g } })} />
            </div>
          )}
          {subject.id === "import" && subject.import && (
            <Slider
              label="Real height"
              value={subject.import.heightCm}
              min={0.2}
              max={importMaxHeightCm(subject.import.aspect)}
              step={0.1}
              onChange={(v) => act({ type: "setImportHeight", heightCm: v })}
              fmt={(v) => `${v.toFixed(1)} cm`}
            />
          )}
          {subject.id === "picture" && subject.picture && (
            <div className="space-y-2">
              {subject.picture.rung !== subject.picture.suggested && (
                <p className="text-[11px] leading-snug text-amber-100/80">
                  You chose {RUNG_INFO[subject.picture.rung].label}; the picture suggested {RUNG_INFO[subject.picture.suggested].label}.
                </p>
              )}
              <Choice label="Make it as" options={["revolve", "card"] as const} value={subject.picture.rung} onPick={(r) => act({ type: "setPictureOptions", patch: { rung: r } })} />
              <Choice label="Made of" options={PICTURE_MATERIALS} value={subject.picture.material} onPick={(m) => act({ type: "setPictureOptions", patch: { material: m } })} />
              <Slider
                label="Real height"
                value={subject.picture.heightCm}
                min={0.2}
                max={importMaxHeightCm(pictureAspect(subject.picture))}
                step={0.1}
                onChange={(v) => act({ type: "setPictureOptions", patch: { heightCm: v } })}
                fmt={(v) => `${v.toFixed(1)} cm`}
              />
              {subject.picture.rung === "card" && (
                <Slider label="Thickness" value={subject.picture.thicknessMm} min={0.3} max={20} step={0.1} onChange={(v) => act({ type: "setPictureOptions", patch: { thicknessMm: v } })} fmt={(v) => `${v.toFixed(1)} mm`} />
              )}
              <label className="flex items-center justify-between text-[11px] text-white/70">
                Picture on the back too (mirrored)
                <input type="checkbox" checked={subject.picture.wrap} onChange={(e) => act({ type: "setPictureOptions", patch: { wrap: e.target.checked } })} className="accent-white" />
              </label>
              <div className="flex gap-1">
                <button type="button" onClick={() => void editCutout()} className={`${pill(false)} border border-white/10`}>Edit cut-out…</button>
                <button type="button" onClick={() => void exportProduct()} disabled={pictureMsg.busy || pictureEntryNow?.status !== "ready"} className={`${pill(false)} border border-white/10 disabled:opacity-40`}>
                  Export (.zip)
                </button>
              </div>
            </div>
          )}
          {subject.id === "picture" && pictureEntryNow?.status === "missing" && (
            <div role="alert" className="space-y-1.5 rounded-lg border border-amber-300/30 bg-amber-300/10 p-2 text-[11px] leading-snug text-amber-100">
              <p>
                <strong className="font-medium">Missing.</strong> {pictureEntryNow.error}
              </p>
              <button type="button" onClick={() => pictureInput.current?.click()} disabled={pictureMsg.busy} className="rounded-md border border-amber-200/40 px-2 py-1 hover:bg-amber-200/10 disabled:opacity-40">
                Upload the picture to restore…
              </button>
            </div>
          )}
          {pictureMsg.error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-300/30 bg-red-400/10 p-2 text-[11px] leading-snug text-red-100">
              <span className="flex-1">Not opened. {pictureMsg.error}</span>
              <button type="button" onClick={() => setPictureMsg({ busy: false, error: null, notes: [] })} className="shrink-0 text-red-100/70 hover:text-red-50" aria-label="Dismiss picture message">
                ✕
              </button>
            </div>
          )}
          {pictureMsg.notes.length > 0 && (
            <ul role="status" className="list-disc space-y-0.5 pl-4 text-[11px] leading-snug text-white/50">
              {pictureMsg.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          {importing.error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-300/30 bg-red-400/10 p-2 text-[11px] leading-snug text-red-100">
              <span className="flex-1">Not imported. {importing.error}</span>
              <button type="button" onClick={() => setImporting({ busy: false, error: null, notes: [] })} className="shrink-0 text-red-100/70 hover:text-red-50" aria-label="Dismiss import message">
                ✕
              </button>
            </div>
          )}
          {subject.id === "import" && importEntry?.status === "missing" && (
            <div role="alert" className="space-y-1.5 rounded-lg border border-amber-300/30 bg-amber-300/10 p-2 text-[11px] leading-snug text-amber-100">
              <p>
                <strong className="font-medium">Missing.</strong> {importEntry.error}
              </p>
              <button type="button" onClick={() => fileInput.current?.click()} disabled={importing.busy} className="rounded-md border border-amber-200/40 px-2 py-1 hover:bg-amber-200/10 disabled:opacity-40">
                Import to restore…
              </button>
            </div>
          )}
          {subject.id === "import" && importing.notes.length > 0 && (
            <ul role="status" className="list-disc space-y-0.5 pl-4 text-[11px] leading-snug text-white/50">
              {importing.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <p className="text-[11px] leading-snug text-white/35">
            Pictures and models you bring stay on this device. Drop a PNG (best with a transparent background), JPEG, WebP, .glb or .gltf anywhere on the studio.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Lighting setup</h2>
          <div className="flex flex-wrap gap-1">
            {Object.entries(PRESETS).map(([k, p]) => (
              <button key={k} onClick={() => act({ type: "applyPreset", key: k })} className={`${pill(preset === k)} border border-white/10`}>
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
            {LIGHT_IDS.map((id) => (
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
            <input type="checkbox" checked={L.on} onChange={(e) => act({ type: "setLight", id: sel, patch: { on: e.target.checked } })} className="accent-white" />
          </label>
          <div className="flex gap-1 rounded-xl bg-white/5 p-1">
            {SHAPES.map((s) => (
              <button key={s.key} onClick={() => act({ type: "setLight", id: sel, patch: { shape: s.key } })} className={`${pill(L.shape === s.key)} flex-1`}>
                {s.label}
              </button>
            ))}
          </div>
          <Slider label="Power" value={L.intensity} min={0} max={40} step={0.5} onChange={(v) => act({ type: "setLight", id: sel, patch: { intensity: v } })} />
          <Slider label="Colour temperature" value={L.temp} min={2500} max={9000} step={100} onChange={(v) => act({ type: "setLight", id: sel, patch: { temp: v } })} fmt={(v) => `${v} K`} />
          <Slider label="Softbox size" value={L.size} min={0.6} max={3.2} step={0.1} onChange={(v) => act({ type: "setLight", id: sel, patch: { size: v } })} fmt={(v) => `${v.toFixed(1)} m`} />
          <Slider label="Height" value={L.pos[1]} min={0.4} max={3.6} step={0.1} onChange={(v) => act({ type: "setLight", id: sel, patch: { y: v } })} fmt={(v) => `${v.toFixed(1)} m`} />
        </section>

        <section className="space-y-2">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Set</h2>
          <div className="flex flex-wrap gap-1.5">
            {BACKDROPS.map((b) => (
              <button
                key={b.name}
                title={b.name}
                aria-label={b.name}
                onClick={() => act({ type: "setBackdrop", color: b.color })}
                className={`h-6 w-6 rounded-full border-2 ${doc.backdrop.color === b.color ? "border-white" : "border-white/15"}`}
                style={{ background: b.color }}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] text-white/70">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={doc.set.props} onChange={(e) => act({ type: "setSet", patch: { props: e.target.checked } })} className="accent-white" /> Props
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={doc.subject.spin} onChange={(e) => act({ type: "setSpin", spin: e.target.checked })} className="accent-white" /> Turntable
            </label>
            <label className="flex items-center gap-1.5" title="Black cards beside the bottle give dark glass with bright edge lines">
              <input type="checkbox" checked={doc.set.cards} onChange={(e) => act({ type: "setSet", patch: { cards: e.target.checked } })} className="accent-white" /> Black cards
            </label>
          </div>
        </section>

        {!camMode ? (
          <section className="space-y-2">
            <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Walk the studio</h2>
            <div className="flex flex-wrap gap-1">
              {VIEWS.map((v) => (
                <button key={v.key} onClick={() => act({ type: "setView", view: v.key })} className={`${pill(!tour && doc.camera.view === v.key)} border border-white/10`}>
                  {v.label}
                </button>
              ))}
              <button onClick={() => setTour((t) => !t)} className={`${pill(tour)} border border-white/10`}>
                {tour ? "Stop tour" : "Auto tour"}
              </button>
            </div>
            <button type="button" onClick={startWalk} className={`${pill(false)} w-full border border-white/20 bg-white/[0.06]`}>
              Walk in first person
            </button>
            <p className="text-[11px] leading-snug text-white/40">
              Drag to orbit, right-drag to pan, scroll to move in. Rise above the ceiling for a plan view. Or walk the room at eye height:
              W A S D or the arrow keys, the mouse to look, Shift to hurry, Esc to stop.
            </p>
          </section>
        ) : (
          <section className="space-y-3">
            <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Shots</h2>
            <div className="flex flex-wrap gap-1">
              {SHOTS.map((s) => (
                <button key={s.key} onClick={() => act({ type: "goShot", shot: s.key })} className={`${pill(shot === s.key)} border border-white/10`}>
                  {s.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] leading-snug text-white/40">
              {shot ? SHOTS.find((s) => s.key === shot)!.blurb : "Custom camera position."}
            </p>
            <Slider label="Angle around the set" value={pose.az} min={-95} max={95} step={1} onChange={(v) => act({ type: "setPose", patch: { az: v } })} fmt={(v) => `${v.toFixed(0)}°`} />
            <Slider label="Lens height" value={pose.h} min={0.2} max={4.4} step={0.05} onChange={(v) => act({ type: "setPose", patch: { h: v } })} fmt={(v) => `${v.toFixed(2)} m`} />
            <Slider label="Distance" value={pose.dist} min={0.1} max={9} step={0.1} onChange={(v) => act({ type: "setPose", patch: { dist: v } })} fmt={(v) => `${v.toFixed(1)} m`} />
            <label className="flex items-center justify-between text-[11px] text-white/70">
              Slow sweep
              <input type="checkbox" checked={sweep} onChange={(e) => toggleSweep(e.target.checked)} className="accent-white" />
            </label>
          </section>
        )}

        <section className="space-y-3">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Exposure and lens</h2>
          <Slider label="Exposure" value={ev} min={-2} max={2} step={0.1} onChange={(v) => act({ type: "setExposure", ev: v })} fmt={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)} EV`} />
          <Slider label="Focal length" value={focal} min={24} max={135} step={1} onChange={(v) => act({ type: "setPose", patch: { focal: v } })} fmt={(v) => `${Math.round(v)} mm`} />
          <Slider label="Aperture" value={aperture} min={1.4} max={16} step={0.1} onChange={(v) => act({ type: "setPose", patch: { aperture: v } })} fmt={(v) => `f/${v.toFixed(1)}`} />
          <div className="flex gap-1 rounded-xl bg-white/5 p-1">
            {(Object.keys(ASPECTS) as Aspect[]).map((a) => (
              <button key={a} onClick={() => act({ type: "setAspect", aspect: a })} className={`${pill(aspect === a)} flex-1`}>{a}</button>
            ))}
          </div>
          <div>
            <div className="mb-1 text-[11px] text-white/60">Quality</div>
            <div className="flex gap-0.5 rounded-xl bg-white/5 p-1">
              {QUALITY_SETTINGS.map((q) => (
                <button
                  key={q}
                  onClick={() => act({ type: "setQuality", quality: q })}
                  aria-pressed={doc.quality === q}
                  className={`${pill(doc.quality === q)} flex-1 px-1.5`}
                >
                  {QUALITY_LABEL[q]}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] leading-snug text-white/40" aria-live="polite">
              {tierNote} Glass, the mirror turntable, depth of field and bloom are drawn in Camera view only; High and
              Cinema add the mirror and bloom.
            </p>
          </div>
          {!camMode && (
            <p className="text-[11px] leading-snug text-white/40">
              Focus, depth of field, grain and the viewfinder show in Camera view.
            </p>
          )}
        </section>

        <section className="mt-auto space-y-2 border-t border-white/10 pt-3" aria-label="Share">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Share</h2>
            <button type="button" onClick={() => void makeShareLink()} className={`${pill(false)} border border-white/10`}>
              Copy share link
            </button>
          </div>
          {share && (
            <div role="status" className="space-y-1">
              <input
                readOnly
                value={share.url}
                aria-label="Share link"
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-md border border-white/15 bg-black/40 px-2 py-1 font-mono text-[10px] text-white/80"
              />
              <p className="text-[11px] leading-snug text-white/55">
                {share.copied ? "Copied. " : "Copy the link above. "}
                {share.url.length} characters.
              </p>
            </div>
          )}
          <p className="text-[11px] leading-snug text-white/40">
            The link holds this setup: lights, camera, backdrop, set and the product with its settings. Nothing is uploaded; the setup rides in
            the link itself. Pictures and models you brought are never in it: if one is on the turntable, the link gives its name and size, and
            whoever opens it imports their own copy. Opening a link replaces the setup on that device; Undo puts theirs back.
          </p>
          {st.beforeShare && (
            <div className="space-y-1 rounded-lg border border-white/10 bg-white/[0.04] p-2 text-[11px] leading-snug text-white/70">
              <p>Your setup from before you opened a shared link is kept.</p>
              <div className="flex gap-1">
                <button type="button" onClick={putBackOwnSetup} className={`${pill(false)} border border-white/10`}>
                  Put my setup back
                </button>
                <button type="button" onClick={store.forgetBeforeShare} className={`${pill(false)} border border-white/10`}>
                  Forget it
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="space-y-2 border-t border-white/10 pt-3">
          <div className="flex items-center gap-1">
            <button type="button" onClick={undo} disabled={!canUndo} title="Undo (⌘Z / Ctrl+Z)" className={`${pill(false)} border border-white/10 disabled:opacity-30`}>
              Undo
            </button>
            <button type="button" onClick={redo} disabled={!canRedo} title="Redo (⇧⌘Z / Ctrl+Y)" className={`${pill(false)} border border-white/10 disabled:opacity-30`}>
              Redo
            </button>
            <button type="button" onClick={reset} title="Back to the default setup (can be undone)" className={`${pill(false)} ml-auto border border-white/10`}>
              Reset setup
            </button>
          </div>
          <p className="text-[11px] leading-snug text-white/40">
            {st.saved === "unavailable" ? "Not saved: this browser blocks storage." : "Your setup is saved on this device automatically."}
          </p>
          <div className="flex items-center justify-between gap-2 text-[11px] text-white/60">
            <span>
              Mood: <strong className="font-medium text-white/85">{MOOD_SPECS[room.mood].label}</strong>
            </span>
            <button
              type="button"
              onClick={changeMood}
              title="Back to the entry screen to pick Noir or Daylight. The room reloads; your setup is kept."
              className={`${pill(false)} border border-white/10`}
            >
              Change mood…
            </button>
          </div>
          <p className="text-[11px] leading-snug text-white/40">
            {st.saved === "unavailable"
              ? "Changing mood reloads the room. This browser blocks storage, so your setup would start again from the default."
              : "Changing mood goes back to the entry screen and reloads the room. Your setup is kept."}
          </p>
          {st.notice && (
            <div role="status" className="flex items-start gap-2 rounded-lg border border-amber-300/30 bg-amber-300/10 p-2 text-[11px] leading-snug text-amber-100">
              <span className="flex-1">{st.notice}</span>
              <button type="button" onClick={store.dismissNotice} className="shrink-0 text-amber-100/70 hover:text-amber-50" aria-label="Dismiss message">
                ✕
              </button>
            </div>
          )}
        </section>

        <p className="border-t border-white/10 pt-3 text-[11px] leading-snug text-white/30">
          {subject.id === "bottle"
            ? "Procedural bottle and set. The brand on the label is made up."
            : subject.id === "import"
              ? "Your model on a procedural set. It never leaves this device."
              : `Procedural ${product.name.toLowerCase()} and set.`}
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

      {/* the product's credit stays on screen with it, whether or not the panel is open */}
      {product.credit && (
        <p className="pointer-events-none absolute left-1/2 top-3 max-w-[60vw] -translate-x-1/2 rounded-full bg-black/45 px-3 py-1 text-center text-[11px] text-white/75 backdrop-blur">
          {product.credit}
        </p>
      )}
      {dropping && (
        <div className="pointer-events-none absolute inset-3 grid place-items-center rounded-2xl border-2 border-dashed border-white/50 bg-black/50 text-sm text-white/90">
          Drop a picture to make a product from it, or a .glb or .gltf to put it on the turntable. It stays on this device.
        </div>
      )}

      {editor && (
        <PictureEditor
          session={editor}
          onClose={() => setEditor(null)}
          onPlace={(ref, notes) => {
            setEditor(null);
            // Restoring a picture product the setup names but this device lacks: keep the setup's choices.
            const was = missingPicture();
            const placed = was ? { ...ref, rung: was.rung, heightCm: was.heightCm, material: was.material, thicknessMm: was.thicknessMm, wrap: was.wrap } : ref;
            act({ type: "setPicture", ref: placed });
            setPictureMsg({ busy: false, error: null, notes: was ? [...notes, `Put in place of “${was.name}” with the setup's rung, size and material.`] : notes });
          }}
        />
      )}

      {!panelOpen && walking === null && (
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

      {st.shareNotice && (
        <div
          role={st.shareNotice.ok ? "status" : "alert"}
          // at the bottom, clear of the Capture button: at the top it would lie over the flag in the Wide view (RULES 5)
          className={`absolute bottom-24 left-1/2 z-10 flex w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2 items-start gap-3 rounded-xl border p-3 text-[12px] leading-snug backdrop-blur-xl ${
            st.shareNotice.ok ? "border-white/15 bg-black/60 text-white/85" : "border-red-300/30 bg-red-950/60 text-red-100"
          }`}
        >
          <span className="flex-1">{st.shareNotice.text}</span>
          {st.shareNotice.ok && st.beforeShare && (
            <button type="button" onClick={putBackOwnSetup} className="shrink-0 rounded-md border border-white/25 px-2 py-1 text-[11px] hover:bg-white/10">
              Put my setup back
            </button>
          )}
          <button type="button" onClick={store.dismissShareNotice} className="shrink-0 px-1 text-white/60 hover:text-white" aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {/* first-person walking: help while walking, and a way back in after Esc */}
      {walking === "user" && !camMode && (
        <>
          {!walkPaused && walkStatus.ready && (
            <>
              <span className="pointer-events-none absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/70" aria-hidden="true" />
              <p className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-4 py-2 text-[12px] text-white/80 backdrop-blur">
                W A S D or arrows to walk · mouse to look · Shift to hurry · Esc to pause
              </p>
            </>
          )}
          {!walkStatus.ready && !walkStatus.error && (
            <p className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/60 px-4 py-2 text-sm text-white/80">Getting ready to walk…</p>
          )}
          {(walkPaused || walkStatus.error) && (
            <div className="absolute inset-0 grid place-items-center bg-black/35">
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/15 bg-black/70 p-5 text-center text-sm text-white/85 backdrop-blur-xl">
                {walkStatus.error ? (
                  <p>{walkStatus.error}</p>
                ) : (
                  <>
                    <button type="button" onClick={captureMouse} autoFocus className="rounded-full bg-white px-5 py-2 font-medium text-black">
                      Click to keep walking
                    </button>
                    <p className="max-w-[28rem] text-[12px] text-white/60">
                      The mouse is free. Click to look around with it again; the arrow keys walk and turn either way.
                    </p>
                  </>
                )}
                <button type="button" onClick={stopWalk} className="rounded-full border border-white/25 px-4 py-1.5 text-[12px] hover:bg-white/10">
                  Stop walking (Esc)
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <Diagram lights={lights} sel={sel} onSelect={setSel} camMode={camMode} pose={pose} productRadius={frameOf(product).radius} />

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
  lights, sel, onSelect, camMode, pose, productRadius,
}: {
  lights: Record<LightId, LightCfg>;
  sel: LightId;
  onSelect: (id: LightId) => void;
  camMode: boolean;
  pose: CamPose;
  productRadius: number;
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
        <circle cx={X(0)} cy={Z(0)} r={Math.max(0.12, productRadius) * s} fill="#ffffff55" />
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
