"use client";

import { flushSync } from "react-dom";
import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from "react";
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
import { BlendFunction, ToneMappingMode, type DepthOfFieldEffect, type EffectComposer as EffectComposerImpl } from "postprocessing";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import {
  BACKDROPS,
  PRESETS,
  panelDims,
  type BoxShape,
  type LightCfg,
  type LightId,
} from "@/studio/lights";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeftIcon, ArrowRightIcon, RecordIcon, XIcon } from "@/components/ui/icons";
import { EDITOR_PATH, handOver } from "@/studio/edit/handoff";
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
  shotPose,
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
import { Gallery } from "@/studio/gallery/Gallery";
import { GALLERY, GALLERY_NAME, MAKER } from "@/studio/gallery/works";
import { GalleryCard } from "./GalleryCard";
import { useBootReport } from "./StudioBoot";
import { Presence } from "./ui/presence";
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
import { QualityDirector, qualityRuntime, useQuality } from "@/studio/qualityRuntime";
import { encodeShare, SHARE_PARAM } from "@/studio/share";
import type { DynamicScene } from "@/studio/walk/proxies";
import type { WalkKind, WalkStatus } from "@/studio/walk/WalkMode";
import { MissingProduct } from "@/studio/products/MissingProduct";
import { analyse, downsample, type Review } from "@/studio/play/analyse";
import { BRIEFS, briefById, setupFacts, type Brief } from "@/studio/play/briefs";
import { renderMasks, type MaskRequest, type Masks } from "@/studio/play/masks";
import { loadProgress, recordAttempt, saveProgress, type Progress } from "@/studio/play/progress";
import { advance, finished, startTutorial, type TutorialState } from "@/studio/play/tutorial";
import { addToJournal, deleteFromJournal, exportName, listJournal, productKeys, scoreFromReview, type JournalEntry, type JournalScore } from "@/studio/play/journal";
import { contentKey } from "@/studio/products/localStore";
import { BriefPicker, JournalDialog, PlayCard, ReviewDialog } from "./play/PlayUI";
import { Dock, DOCK_ITEMS, DOCK_LABEL, type DockCat } from "./Dock";
import { Checkbox } from "./ui/checkbox";
import { Slider as UiSlider } from "./ui/slider";
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";
import { Toggle } from "./ui/toggle";
import { Button } from "./ui/button";
import { cn } from "@/lib/utils";
import { Photographer, type MoveDir } from "@/studio/crew/director";
import { probeRender, type LiveGl } from "@/studio/render/probe";
import { PreviewRender } from "@/studio/workstation/PreviewRender";
import { RENDER_LABEL, type Availability, type RenderInfo } from "@/studio/render/rules";
import PhotographerModel, { crewDevStats } from "@/studio/crew/PhotographerModel";
import { VideoDriverBridge, type VideoDriver } from "@/studio/video/VideoDriver";
import { frameTime, MOVES_MAX_SECONDS, MOVES_MIN_SECONDS, recordingLook, VIGNETTE, videoDims, type MoveSample, type RecordingLook, type VideoKind } from "@/studio/video/plan";
import { videoHold } from "@/studio/video/hold";
import type { RunVideo } from "./video/VideoDialog";
// Photographer v2 spike (ADR-005 "Photographer v2", PHASES "Phase 12"): development only, and only with ?crew=v2.
// It is not in production builds, and without the switch nothing of it is loaded.
// the photographer (ADR-005 "Photographer v2 adopted"): loaded after the room; v1 stands in meanwhile, and `?crew=v1` keeps v1
const PhotographerV2 = lazy(() => import("@/studio/crew/v2/PhotographerV2"));
const wantsCrewV1 = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("crew") === "v1";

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
// The path-traced Render (Phase 8b): its dialog, the traced set and both tracers are one lazy chunk,
// fetched only when Render is pressed. The live view never loads or runs any of it.
const RenderDialog = lazy(() => import("./render/RenderDialog"));
// the Video dialog (PRD-007): loads when "Video…" is pressed; its encoder only when Record is pressed
const VideoDialog = lazy(() => import("./video/VideoDialog"));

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
/**
 * What the capture needs from inside the canvas: a fresh frame of the current setup (the canvas
 * draws on demand, so what it holds may predate the last change), and the review's masks (play/masks.ts).
 */
/**
 * Tells the loading screen that the room is on screen: once, after the first frame has been drawn (shaders
 * compiled, the lightmap uploaded). One callback, then nothing: it asks for no frames of its own (RULES 23).
 */
function FirstFrame({ onDrawn }: { onDrawn: () => void }) {
  const told = useRef(false);
  useFrame(() => {
    if (told.current) return;
    told.current = true;
    // this runs before the frame is drawn; the next animation frame is after it
    requestAnimationFrame(onDrawn);
  });
  return null;
}

interface CaptureBridge {
  redraw: () => Promise<void>;
  masks: (req: MaskRequest) => Masks;
  /** What the live canvas draws with: read once, to decide whether a Render can be made here. */
  glInfo: () => LiveGl;
}

function Stage({
  doc, room, lights, sel, pose, start, dest, tour, dragging, walking, masksRef, crew, carrying, tracing, videoRef, videoLook, videoShadow,
  onSelect, onMove, onDrag, onTourStop, onWalkStatus, onWalkPaused, onGalleryOpen,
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
  /** A framed photograph on the front wall was clicked (PRD-006): open its card. */
  onGalleryOpen: (id: string) => void;
  /** Filled in here so the review, outside the canvas, can render masks with this canvas's renderer. */
  masksRef: RefObject<CaptureBridge | null>;
  /** The photographer (PRD-004, Phase 7), and whether they are carrying a light right now. */
  crew: Photographer;
  carrying: boolean;
  /** The Render dialog is open: the turntable rests, so the live canvas is idle and the GPU is the tracer's. */
  tracing: boolean;
  /** Filled in here so a video recording, outside the canvas, can draw it frame by frame (ADR-014). */
  videoRef: RefObject<VideoDriver | null>;
  /** While a video is recorded: the effects' settings that make it look like the viewfinder at its size. */
  videoLook: RecordingLook | null;
  /** Contact-shadow bakes owed to video recordings: a recording bakes it on every frame it draws. */
  videoShadow: number;
}) {
  const camMode = doc.camera.mode === "camera";
  // the v2 spike's development switch, read once
  const [crewV1] = useState(wantsCrewV1);
  const getState = useThree((s) => s.get);
  useEffect(() => {
    masksRef.current = {
      redraw: () =>
        new Promise<void>((resolve) => {
          getState().invalidate();
          // two animation frames: one to render, one so the drawing is in the canvas
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
      masks: (req) => {
        const st = getState();
        return renderMasks(st.gl, st.scene, st.camera, req);
      },
      glInfo: () => {
        const gl = getState().gl.getContext();
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        return {
          renderer: String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
          floatTargets: typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext && !!gl.getExtension("EXT_color_buffer_float"),
        };
      },
    };
    return () => {
      masksRef.current = null;
    };
  }, [getState, masksRef]);
  // Development only: where a point in the room is on screen now, for browser checks that drag a softbox.
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const w = window as unknown as { __screenOf?: (p: [number, number, number]) => [number, number] };
    w.__screenOf = (p) => {
      const st = getState();
      const v = new Vector3(...p).project(st.camera);
      const r = st.gl.domElement.getBoundingClientRect();
      return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
    };
    return () => {
      delete w.__screenOf;
    };
  }, [getState]);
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
  const shadowKey = `${subject.id}:${subject.import?.key ?? ""}:${subject.import?.heightCm ?? ""}:${imported?.status ?? ""}:${pic ? `${pic.key}:${pic.rung}:${pic.heightCm}:${pic.thicknessMm}:${pic.reliefDepth}` : ""}:${pictured?.status ?? ""}`;
  // Re-bake without re-creating: the contact shadow draws while it has drawn fewer than `frames`
  // frames, so one more allowed frame is one more bake. (Re-mounting it leaked its buffers: 4.3 MB a switch.)
  const [shadowBake, setShadowBake] = useState({ key: shadowKey, frames: 1 });
  if (shadowBake.key !== shadowKey) setShadowBake({ key: shadowKey, frames: shadowBake.frames + 1 });
  const bokeh = clamp((16 * (focal / 50)) / aperture, 0, 16);
  const focusRange = 0.5 + aperture * 0.22;

  // Bake what the glossy things reflect: the actual softboxes, backdrop and cards.
  // a light the photographer carries is a drag too: cheap reflection rebuilds until it is let go (RULES 24)
  const map = useStudioEnv(lights, doc.backdrop.color, doc.set.cards, { size: spec.envSize, dragging: dragging || carrying, mood: room.mood });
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
  const composer = useRef<EffectComposerImpl>(null);
  useLayoutEffect(() => {
    if (!camMode) studioCam.current?.position.set(...start.pos);
  }, [camMode, start]);

  return (
    <RoomContext.Provider value={roomValue}>
    <EnvContext.Provider value={env}>
      <color attach="background" args={[mood.background]} />

      {/* walking widens the view to a natural eye; the same camera either way (RULES 23a) */}
      <PerspectiveCamera ref={studioCam} makeDefault={!camMode} fov={walk ? 70 : STUDIO_FOV} near={0.05} far={80} position={start.pos} />
      <PerspectiveCamera makeDefault={camMode} fov={vfov} near={0.1} far={80} position={poseToPos(pose)} />
      {camMode ? <CameraLook ty={pose.ty} /> : null}
      <OrbitControls
        key={`orbit-${camMode ? "camera" : "studio"}`}
        makeDefault
        enabled={!camMode && !dragging && !walk}
        target={start.target}
        minDistance={0.5}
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
      {/* the framed photographs on the front wall (PRD-006); clickable in Studio view, not while walking */}
      <Gallery onOpen={!camMode && !walk ? onGalleryOpen : undefined} />
      <Ceiling />
      <SetDressing lights={lights} />
      <Backdrop color={doc.backdrop.color} />
      <Subject subject={subject} spin={subject.spin && !tracing} mirror={mirror} mirrorSize={fx.mirrorSize} transmission={transmission} />
      {/* a product the setup names but this device does not have (a shared link): shown as missing */}
      <MissingProduct subject={subject} importStatus={imported?.status ?? null} pictureStatus={pictured?.status ?? null} />
      {doc.set.props && <Props />}
      <Flags visible={doc.set.cards && !camMode} />
      {!camMode && <CameraModel pose={pose} viewer={studioCam} />}
      {/* the camera's own picture of the set, for the screens on the tether desk: drawn once after each settled change, in Studio view */}
      <PreviewRender doc={doc} pose={pose} active={!camMode && !tracing} />
      {/* the photographer: out of shot in Camera view, and you are them when walking */}
      {crewV1 ? (
        <PhotographerModel crew={crew} visible={!camMode && !walk} />
      ) : (
        <Suspense fallback={<PhotographerModel crew={crew} visible={!camMode && !walk} />}>
          <PhotographerV2 crew={crew} visible={!camMode && !walk} rest={tracing} />
        </Suspense>
      )}
      {/* baked once per product: the subject and props are static, and re-rendering this every frame is wasted work */}
      {/* a video recording bakes it on every frame, so it turns with the product (ADR-014 §2) */}
      <ContactShadows position={[0, 0.082, 0]} opacity={0.4} scale={3.2} blur={2.2} far={1.2} resolution={512} frames={shadowBake.frames + videoShadow} />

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

      <VideoDriverBridge driverRef={videoRef} composerRef={composer} />
      <EffectComposer ref={composer} multisampling={spec.msaa}>
        {dof ? <DepthOfField ref={dofRef} focusDistance={focusDist} focusRange={focusRange} bokehScale={bokeh} resolutionScale={videoLook?.dofResolutionScale} /> : <></>}
        {bloom ? <Bloom intensity={0.3} luminanceThreshold={1.2} luminanceSmoothing={0.2} mipmapBlur levels={videoLook?.bloomLevels} /> : <></>}
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        {camMode ? <Vignette offset={VIGNETTE.offset} darkness={videoLook?.vignetteDarkness ?? VIGNETTE.darkness} /> : <></>}
        {camMode ? <Noise opacity={0.045} blendFunction={BlendFunction.SOFT_LIGHT} /> : <></>}
      </EffectComposer>
    </EnvContext.Provider>
    </RoomContext.Provider>
  );
}

/* ------------------------------------------------------------------ */
/* UI                                                                  */
/* ------------------------------------------------------------------ */
/** The width of a dock card, in pixels. */
const FLYOUT_W = 352;

const pill = (active: boolean) =>
  `rounded-lg px-2.5 py-1.5 text-xs transition ${
    active ? "bg-white text-black" : "text-white/65 hover:bg-white/10"
  }`;

/** A labelled slider: the shadcn/ui slider, with the name and the reading announced by screen readers. */
function Slider({
  label, value, min, max, step, onChange, fmt,
}: {
  label: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; fmt?: (v: number) => string;
}) {
  const id = useId();
  const reading = fmt ? fmt(value) : value.toFixed(1);
  return (
    <div className="block text-[11px] text-white/60">
      <span className="flex justify-between">
        <span id={id}>{label}</span>
        <span className="font-mono tabular-nums text-white/80" aria-hidden="true">{reading}</span>
      </span>
      <UiSlider
        className="mt-2"
        min={min} max={max} step={step} value={[value]}
        onValueChange={(v) => onChange(v[0])}
        aria-labelledby={id}
        aria-valuetext={reading}
      />
    </div>
  );
}

/** One of a few named options, as a segmented row: the shadcn/ui toggle group (a choice that is not a tab). */
function Segment<T extends string>({
  label, options, value, onPick, wrap = false, className,
}: {
  label?: string;
  options: readonly { key: T; label: ReactNode; title?: string }[];
  value: T | null;
  onPick: (v: T) => void;
  /** Loose, outlined buttons that wrap, instead of one filled track. */
  wrap?: boolean;
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      size="sm"
      variant={wrap ? "outline" : "default"}
      spacing={1}
      aria-label={label}
      value={value ?? ""}
      onValueChange={(v) => { if (v) onPick(v as T); }}
      className={cn(wrap ? "w-full flex-wrap" : "w-full rounded-xl bg-muted p-1 ring-1 ring-inset ring-white/30", className)}
    >
      {options.map((o) => (
        <ToggleGroupItem key={o.key} value={o.key} title={o.title} className={wrap ? "" : "flex-1"}>
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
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
      <Segment className="mt-1 [&_[data-slot=toggle-group-item]]:capitalize" label={label} options={options.map((o) => ({ key: o, label: o }))} value={value} onPick={onPick} />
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
  // the loading screen (StudioBoot) stays up until the room's first frame is drawn
  const bootReport = useBootReport();
  const onFirstFrame = useCallback(() => bootReport({ stage: "ready" }), [bootReport]);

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

  // The photographer (PRD-004 stage C, Phase 7): not in the scene document; they visualise one
  // directed action, "move a light", whose change is one ordinary command (crew/director.ts).
  const crew = useMemo(() => new Photographer(store), [store]);
  useEffect(() => crew.attach(), [crew]);
  const crewStatus = useSyncExternalStore(crew.subscribe, crew.getStatus, crew.getStatus);
  const [crewNote, setCrewNote] = useState<string | null>(null);
  const [reduceMotion, setReduceMotion] = useState<boolean>(() => readReduceMotion());
  useEffect(() => crew.setReduced(reduceMotion), [crew, reduceMotion]);
  useEffect(() => crew.setInstant(walking !== null), [crew, walking]);
  const askMove = (dir: MoveDir) => setCrewNote(crew.move(sel, dir));
  const chooseReduceMotion = (on: boolean) => {
    setReduceMotion(on);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ v: 1, reduceMotion: on }));
    } catch {
      /* storage blocked: the choice lasts this session */
    }
  };

  // Play (PRD-003, Phase 6): an optional brief, the tutorial's steps, progress and the Journal.
  // None of it is in the scene document: a setup is the same with or without a brief.
  const maskFn = useRef<CaptureBridge | null>(null);
  const [progress, setProgress] = useState<Progress>(() => loadProgress(playStorage()));
  const [briefId, setBriefId] = useState<string | null>(null);
  const brief = briefById(briefId);
  const [tutorial, setTutorial] = useState<TutorialState | null>(null);
  const [picker, setPicker] = useState(false);
  const [reviewing, setReviewing] = useState<ReviewState | null>(null);
  const [journal, setJournal] = useState<{ open: boolean; loading: boolean; entries: JournalEntry[]; skipped: number }>({ open: false, loading: false, entries: [], skipped: 0 });
  const [shotMsg, setShotMsg] = useState<string | null>(null);
  // The path-traced Render (Phase 8b). `renderAvail` is null until Camera view is first opened.
  const [renderAvail, setRenderAvail] = useState<Availability | null>(null);
  const [rendering, setRendering] = useState<{ doc: StudioDoc; frameShare: number } | null>(null);
  // Video (PRD-007, ADR-014): the dialog, the recording's look while one runs, and the contact-shadow bakes owed
  const [videoOpen, setVideoOpen] = useState(false);
  /** Which kind of video the dialog opens on (it comes back on "My moves" after the user's moves were recorded). */
  const [videoKind, setVideoKind] = useState<VideoKind>("turntable");
  /** The user's moves, recorded live (PRD-007 stage 3): being recorded now, how long so far, and the last ones kept. */
  const [performing, setPerforming] = useState(false);
  const [performSecs, setPerformSecs] = useState(0);
  const [moves, setMoves] = useState<MoveSample[] | null>(null);
  const perform = useRef<{ raf: number; samples: MoveSample[] } | null>(null);
  // The video editor (PRD-008) is a page of its own, /studio/edit, in front of this one: the studio
  // stays mounted behind it, resting (ADR-015 "The editor as its own page"). Its code loads only there.
  const router = useRouter();
  const editorOpen = usePathname() === EDITOR_PATH;
  const editingRef = useRef(false);
  useEffect(() => {
    editingRef.current = editorOpen;
  }, [editorOpen]);
  const [videoLook, setVideoLook] = useState<RecordingLook | null>(null);
  const [videoShadow, setVideoShadow] = useState(0);
  const videoShadowNow = useRef(0);
  /** A recording owns the canvas: nothing else may change the setup meanwhile (read by the undo keys). */
  const videoBusy = useRef(false);
  const [videoHidden, setVideoHidden] = useState(false);
  const videoDriver = useRef<VideoDriver | null>(null);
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
    setEditor({ name: p.name, original: o.original, startMask: maskFromAlpha(c.original), hadCutout: o.hadCutout, notes: [], current: p, depth: files.depth });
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
  // So do the Journal's setups (Phase 6): "Use setup" on a kept shot must find its product.
  useEffect(() => {
    let live = true;
    void (async () => {
      const kept = productKeys((await listJournal()).entries);
      if (!live) return;
      const { history, beforeShare } = store.get();
      const subs = [history.present.subject, ...(beforeShare ? [beforeShare.subject] : [])];
      void pruneImports([...subs.flatMap((sub) => (sub.import ? [sub.import.key] : [])), ...kept.imports]);
      void prunePictures([...subs.flatMap((sub) => (sub.picture ? [sub.picture.key] : [])), ...kept.pictures]);
    })();
    return () => {
      live = false;
    };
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
      // a video is being recorded from this setup: it must not change under it
      if (videoBusy.current) return;
      // the editor has its own undo; the setup is not touched from there
      if (editingRef.current) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) keys.current.undo();
      else if ((k === "z" && e.shiftKey) || (k === "y" && e.ctrlKey)) keys.current.redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The dock: which category's card is open (none when shut), and where the card stands. Ephemeral UI state, not saved.
  const [cat, setCat] = useState<DockCat | null>(null);
  const [flyoutLeft, setFlyoutLeft] = useState(16);
  const [flyoutOrigin, setFlyoutOrigin] = useState(FLYOUT_W / 2);
  const dockButtons = useRef<Partial<Record<DockCat, HTMLButtonElement | null>>>({});
  const flyoutRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const toggleCat = (id: DockCat, button: HTMLButtonElement) => {
    if (cat === id) {
      setCat(null);
      return;
    }
    // the card stands over the icon that opened it, kept inside the window
    const r = button.getBoundingClientRect();
    const left = Math.max(16, Math.min(window.innerWidth - FLYOUT_W - 16, r.left + r.width / 2 - FLYOUT_W / 2));
    setFlyoutLeft(left);
    setFlyoutOrigin(r.left + r.width / 2 - left); // the card grows out of, and folds back into, its icon
    setCat(id);
  };
  // Escape or a click anywhere outside the card and the dock shuts the card (and Escape puts focus back on its icon)
  useEffect(() => {
    if (cat === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setCat(null);
      dockButtons.current[cat]?.focus();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (flyoutRef.current?.contains(t) || dockRef.current?.contains(t)) return;
      setCat(null);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [cat]);
  // Choosing a tool shuts the card; adjusting does not (sliders, switches, and the groups marked data-keep-open stay).
  const onFlyoutClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b || b.disabled || b.closest("[data-keep-open]") || b.getAttribute("role") === "checkbox") return;
    window.setTimeout(() => setCat(null), 140);
  };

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
  // The gallery (PRD-006): which framed photograph's card is open. UI state only, not in the document.
  const [galleryWork, setGalleryWork] = useState<string | null>(null);
  const openGalleryWork = useCallback((id: string) => setGalleryWork(id), []);
  const closeGalleryWork = useCallback(() => setGalleryWork(null), []);

  const { focal, aperture } = pose;
  const { ev, aspect, shot } = doc.camera;
  const camMode = doc.camera.mode === "camera";
  // Walk is for Studio view: in Camera view a card that was open on it is simply not there
  const openCat: DockCat | null = cat && DOCK_ITEMS.some((i) => i.id === cat && (!i.only || (i.only === "camera") === camMode)) ? cat : null;
  // the card stays drawn for a moment after it is shut, so it can fold back into its icon
  const [lastCat, setLastCat] = useState<DockCat | null>(null);
  const [folded, setFolded] = useState(true);
  if (openCat && openCat !== lastCat) setLastCat(openCat);
  if (openCat && folded) setFolded(false);
  useEffect(() => {
    if (openCat) return;
    const t = window.setTimeout(() => setFolded(true), 200);
    return () => window.clearTimeout(t);
  }, [openCat]);
  const cardCat: DockCat | null = openCat ?? (folded ? null : lastCat);
  const cardOpen = openCat !== null;
  // the title chip: its hint line is shown once per view, then folds away (remembered on this device)
  const [hintSeen, setHintSeen] = useState<Record<"studio" | "camera", boolean>>(() => {
    const read = (k: string) => { try { return window.localStorage.getItem(`studio.hint.${k}`) === "1"; } catch { return false; } };
    return { studio: read("studio"), camera: read("camera") };
  });
  const hintView = camMode ? "camera" : "studio";
  const hintOn = !hintSeen[hintView];
  useEffect(() => {
    if (hintSeen[hintView]) return;
    const done = () => {
      setHintSeen((h) => ({ ...h, [hintView]: true }));
      try { window.localStorage.setItem(`studio.hint.${hintView}`, "1"); } catch { /* storage may be blocked */ }
    };
    const t = window.setTimeout(done, 9000);
    window.addEventListener("pointerdown", done, { once: true });
    return () => { window.clearTimeout(t); window.removeEventListener("pointerdown", done); };
  }, [hintView, hintSeen]);
  const preset = doc.preset;

  // viewfinder frame, in CSS px
  const ratio = ASPECTS[aspect];
  let fh = size.h * 0.78;
  let fw = fh * ratio;
  if (fw > size.w * 0.86) {
    fw = size.w * 0.86;
    fh = fw / ratio;
  }

  /** The viewfinder's part of the canvas, at full resolution, and where it sits in the drawing buffer. */
  const grabFrame = () => {
    const canvas = box.current?.querySelector("canvas");
    const f = frame.current;
    if (!canvas || !f) return null;
    const c = canvas.getBoundingClientRect();
    const r = f.getBoundingClientRect();
    const sx = canvas.width / c.width;
    const sy = canvas.height / c.height;
    const crop = { x: Math.round((r.left - c.left) * sx), y: Math.round((r.top - c.top) * sy), w: Math.round(r.width * sx), h: Math.round(r.height * sy) };
    const out = document.createElement("canvas");
    out.width = crop.w;
    out.height = crop.h;
    out.getContext("2d")!.drawImage(canvas, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
    return { out, crop, canvasW: canvas.width, canvasH: canvas.height };
  };
  const flashNow = () => {
    setFlash(true);
    setTimeout(() => setFlash(false), 140);
  };
  const shotName = () => `studio-${aspect.replace(":", "x")}-${Math.round(focal)}mm-f${aperture.toFixed(1)}.png`;
  /** Draw the current setup, then grab it: every capture shows what the document says now. */
  const freshFrame = async () => {
    // a light still in the photographer's hands: put it down first, so the picture matches the setup
    if (crew.getStatus().pending) crew.skip();
    await maskFn.current?.redraw();
    return grabFrame();
  };
  const capture = async () => {
    const g = await freshFrame();
    if (!g) return;
    flashNow();
    const blob = await toBlob(g.out, "image/png");
    if (blob) downloadBlob(blob, shotName());
  };

  /** The analysis copy of a capture and its masks, then the review against a brief (PRD-003). */
  const analyseFrame = (g: NonNullable<ReturnType<typeof grabFrame>>, b: Brief) => {
    const sc = Math.min(1, ANALYSIS_SIZE / Math.max(g.out.width, g.out.height));
    const aw = Math.max(16, Math.round(g.out.width * sc)), ah = Math.max(16, Math.round(g.out.height * sc));
    const full = g.out.getContext("2d")!.getImageData(0, 0, g.out.width, g.out.height).data;
    const rgba = downsample(full, g.out.width, g.out.height, aw, ah);
    const masks = maskFn.current?.masks({ canvasW: g.canvasW, canvasH: g.canvasH, crop: g.crop, outW: aw, outH: ah });
    if (!masks) return null;
    const docNow = store.get().history.present;
    const shot = { w: aw, h: ah, rgba, subject: masks.subject, label: masks.label };
    return { shot, doc: docNow, review: analyse(shot, b.goals, setupFacts(docNow)) };
  };

  const stepOrder = useMemo(() => brief?.steps.map((st) => st.when) ?? [], [brief]);
  const tutRef = useRef<TutorialState | null>(null);
  useEffect(() => {
    tutRef.current = tutorial;
  });
  const markTutorialDone = () =>
    setProgress((p) => {
      if (p.tutorialDone) return p;
      const next = { ...p, tutorialDone: true };
      saveProgress(playStorage(), next);
      return next;
    });
  // The tutorial watches what the player does through the store (any command, from any control).
  const tutorialOn = tutorial !== null;
  useEffect(() => {
    if (!tutorialOn) return;
    let seq = store.get().last.seq;
    return store.subscribe(() => {
      const st = store.get();
      if (st.last.seq === seq || !tutRef.current) return;
      seq = st.last.seq;
      const next = advance(tutRef.current, { cmd: st.last.cmd, doc: st.history.present }, stepOrder);
      if (next === tutRef.current) return;
      tutRef.current = next;
      setTutorial(next);
      if (finished(next, stepOrder)) markTutorialDone();
    });
  }, [store, tutorialOn, stepOrder]);

  const startBrief = (b: Brief) => {
    setPicker(false);
    setBriefId(b.id);
    // the only change a brief makes: its product on the turntable (one undo step, RULES 27)
    if (b.product !== "any" && store.get().history.present.subject.id !== b.product) act({ type: "setProduct", id: b.product });
    const t = b.kind === "tutorial" ? startTutorial(store.get().history.present) : null;
    tutRef.current = t;
    setTutorial(t);
  };
  const leaveBrief = () => {
    setBriefId(null);
    tutRef.current = null;
    setTutorial(null);
  };

  const captureForReview = async () => {
    if (!brief) return;
    const g = await freshFrame();
    if (!g) return;
    flashNow();
    const a = analyseFrame(g, brief);
    const [png, thumb] = await Promise.all([toBlob(g.out, "image/png"), makeThumb(g.out)]);
    if (!a || !png || !thumb) {
      setShotMsg("That capture could not be reviewed. Capture again.");
      return;
    }
    let tutorialDone = false;
    if (tutRef.current) {
      const next = advance(tutRef.current, { captured: true, doc: a.doc }, stepOrder);
      tutRef.current = next;
      setTutorial(next);
      tutorialDone = finished(next, stepOrder);
    }
    setProgress((p) => {
      let next = recordAttempt(p, brief.id, a.review);
      if (tutorialDone) next = { ...next, tutorialDone: true };
      saveProgress(playStorage(), next);
      return next;
    });
    setReviewing({ brief, review: a.review, url: URL.createObjectURL(png), png, thumb, width: g.out.width, height: g.out.height, doc: a.doc, saved: "no", tutorialDone });
  };
  const closeReview = () => {
    setReviewing((r) => {
      if (r) URL.revokeObjectURL(r.url);
      return null;
    });
  };
  /** Keep a shot in the Journal. Its id is its picture's content, so the same capture is kept once. */
  const keepShot = async (png: Blob, thumb: Blob, width: number, height: number, docAt: StudioDoc, score: JournalScore | null, render: RenderInfo | null = null) => {
    const id = await contentKey(new Uint8Array(await png.arrayBuffer()));
    const { entries } = await listJournal();
    return addToJournal({ savedAt: new Date().toISOString(), width, height, png, thumb, doc: docAt, score, render }, id, entries);
  };
  const saveReview = async () => {
    const r = reviewing;
    if (!r) return;
    setReviewing((x) => x && { ...x, saved: "saving" });
    const res = await keepShot(r.png, r.thumb, r.width, r.height, r.doc, scoreFromReview(r.brief.id, r.brief.title, r.review));
    setReviewing((x) => x && { ...x, saved: res.ok ? "yes" : res.error });
  };
  const showShotMsg = (m: string) => {
    setShotMsg(m);
    setTimeout(() => setShotMsg((cur) => (cur === m ? null : cur)), 4000);
  };
  /** Sandbox: keep the shot as it is, unscored. */
  const saveSandboxShot = async () => {
    const g = await freshFrame();
    if (!g) return;
    flashNow();
    const [png, thumb] = await Promise.all([toBlob(g.out, "image/png"), makeThumb(g.out)]);
    if (!png || !thumb) return showShotMsg("That capture could not be kept. Capture again.");
    const res = await keepShot(png, thumb, g.out.width, g.out.height, store.get().history.present, null);
    showShotMsg(res.ok ? (res.duplicate ? "That shot is already in the Journal." : "Saved to the Journal.") : res.error);
  };

  /* ---------- the path-traced Render (Phase 8b) ---------- */
  // Once, when Camera view is first opened: can a Render be made here, and with which tracer?
  // Two questions to the browser; nothing is drawn and no tracer code is loaded.
  useEffect(() => {
    if (!camMode || renderAvail) return;
    let live = true;
    let tries = 0;
    const ask = () => {
      const gl = maskFn.current?.glInfo() ?? null;
      // the canvas may not be up yet on a page that opens straight into Camera view
      if (!gl && tries++ < 120) return void requestAnimationFrame(() => live && ask());
      void probeRender(gl).then((a) => live && setRenderAvail(a));
    };
    ask();
    return () => {
      live = false;
    };
  }, [camMode, renderAvail]);
  /**
   * Record a turntable video (PRD-007, ADR-014): take the canvas over at the video's size, framed as
   * the viewfinder is, draw each frame at its exact time, encode it, and put everything back,
   * finished, cancelled or failed.
   */
  const runVideo: RunVideo = async ({ size: videoSize, fps: videoFps, frames: n, at, codec, file, signal, onFrame }) => {
    const canvas = box.current?.querySelector("canvas");
    const f = frame.current;
    const driver = videoDriver.current;
    if (!canvas || !f || !driver || store.get().history.present.camera.mode !== "camera") throw new Error("the studio is not ready to record (open Camera view).");
    // a light still in the photographer's hands: put it down first, as a capture does
    if (crew.getStatus().pending) crew.skip();
    const c = canvas.getBoundingClientRect();
    const r = f.getBoundingClientRect();
    const viewfinder = { canvas: { width: c.width, height: c.height }, frame: { left: r.left - c.left, top: r.top - c.top, width: r.width, height: r.height }, dpr: qualityRuntime.get().rung.dpr };
    const { width, height } = videoDims(store.get().history.present.camera.aspect, videoSize);
    // a camera move sets the pose on screen, never the document's (RULES 28i): the slow sweep and any glide stop first
    setSweep(false);
    cancelAnimationFrame(tween.current);
    /** Put the camera at a pose and wait until the canvas has it (its own React commits a moment after this one). */
    const place = async (p: CamPose) => {
      if (!samePose(p, poseRef.current)) flushSync(() => showPose(p));
      for (let k = 0; k < 40 && !driver.cameraAt(p); k++) await new Promise((r) => setTimeout(r, 0));
      if (!driver.cameraAt(p)) throw new Error("the camera could not be moved for a frame.");
    };
    // frames drawn and thrown away first: the effects settle at the new size
    const WARM = 3;
    const shadowBefore = videoShadowNow.current;
    const owe = (v: number) => {
      videoShadowNow.current = v;
      setVideoShadow(v);
    };
    videoBusy.current = true;
    try {
      // the encoder and the file writer load now, before the canvas is taken over
      const { recordVideo } = await import("@/studio/video/recorder");
      // Cinema quality, the recording's look and the contact shadow's bakes are in place before the first frame
      driver.prepare();
      setVideoLook(recordingLook(viewfinder, { width, height }));
      owe(shadowBefore + WARM + n);
      setVideoHidden(true);
      await animationFrames(3);
      const out = driver.begin({ width, height, viewfinder });
      const first = at(0);
      if (first.pose) await place(first.pose);
      for (let k = 0; k < WARM; k++) driver.draw(0, first.turn);
      return await recordVideo({
        canvas: out,
        fps: videoFps,
        frames: n,
        codec: codec.codec,
        bitrate: codec.bitrate,
        draw: async (i) => {
          const f = at(i);
          if (f.pose) await place(f.pose);
          driver.draw(frameTime(i, videoFps), f.turn);
        },
        check: () => {
          if (driver.lost()) throw new Error("the graphics card ran out of room (the WebGL context was lost).");
        },
        onFrame: (done, elapsedMs) => onFrame(done, elapsedMs, out),
        signal,
        file,
      });
    } finally {
      const drawn = driver.end();
      // the camera goes back to the setup's own pose
      showPose(store.get().history.present.camera.pose);
      setVideoLook(null);
      // exactly the bakes it drew, and one more at the turntable's own angle
      owe(shadowBefore + drawn + 1);
      setVideoHidden(false);
      videoBusy.current = false;
      await animationFrames(2);
      await maskFn.current?.redraw();
    }
  };

  /* ---------- "Record my moves" (PRD-007 stage 3): what the user does with the camera and the turntable, sampled live ---------- */
  const stopPerforming = (keep: boolean) => {
    const cur = perform.current;
    if (!cur) return;
    perform.current = null;
    cancelAnimationFrame(cur.raf);
    setPerforming(false);
    const last = cur.samples[cur.samples.length - 1];
    if (keep && last && last.t >= MOVES_MIN_SECONDS) setMoves(cur.samples);
    // back to the dialog, on "My moves", to render what was done (or to try again)
    setVideoKind("moves");
    setVideoOpen(true);
  };
  const stopPerformingRef = useRef(stopPerforming);
  useEffect(() => {
    stopPerformingRef.current = stopPerforming;
  });
  const startPerforming = () => {
    if (perform.current) return;
    setVideoOpen(false);
    setPerformSecs(0);
    setPerforming(true);
    const cur = { raf: 0, samples: [] as MoveSample[] };
    perform.current = cur;
    let t0 = -1, a0 = 0, shown = -1;
    const tick = (now: number) => {
      if (perform.current !== cur) return;
      if (t0 < 0) {
        t0 = now;
        a0 = videoHold.live;
      }
      const t = (now - t0) / 1000;
      // the pose on screen (glides, the sweep and sliders included) and how far the turntable has turned
      cur.samples.push({ t, pose: poseRef.current, turn: videoHold.live - a0 });
      // at its longest, or if Camera view is left: kept as it is
      if (t >= MOVES_MAX_SECONDS || store.get().history.present.camera.mode !== "camera") return stopPerformingRef.current(true);
      if (Math.floor(t * 4) !== shown) {
        shown = Math.floor(t * 4);
        setPerformSecs(t);
      }
      cur.raf = requestAnimationFrame(tick);
    };
    cur.raf = requestAnimationFrame(tick);
  };
  useEffect(
    () => () => {
      if (perform.current) cancelAnimationFrame(perform.current.raf);
      perform.current = null;
    },
    [],
  );

  const openRender = () => {
    if (!renderAvail?.ok) return;
    // a light still in the photographer's hands: put it down first, so the Render matches the setup
    if (crew.getStatus().pending) crew.skip();
    setSweep(false);
    setRendering({ doc: store.get().history.present, frameShare: size.h > 0 ? fh / size.h : 0.78 });
  };
  /** Keep a Render in the Journal: labelled as one, never scored. */
  const keepRender = async (png: Blob, picture: HTMLCanvasElement, width: number, height: number, info: RenderInfo) => {
    const at = rendering;
    const thumb = await makeThumb(picture);
    if (!at || !thumb) return "That picture could not be kept. Render again.";
    const res = await keepShot(png, thumb, width, height, at.doc, null, info);
    return res.ok ? (res.duplicate ? "That Render is already in the Journal." : "Saved to the Journal as a Render. It is not scored.") : res.error;
  };

  const openJournal = async () => {
    setJournal({ open: true, loading: true, entries: [], skipped: 0 });
    const r = await listJournal();
    setJournal({ open: true, loading: false, ...r });
  };
  const useJournalSetup = (e: JournalEntry) => {
    const before = store.get().history.present;
    setSweep(false);
    // one undo step; the session's room and this device's quality are kept (RULES 9)
    store.replace({ ...e.doc, quality: before.quality }, { undoable: true });
    follow(before, true);
    setJournal((j) => ({ ...j, open: false }));
  };
  const deleteJournalEntry = async (e: JournalEntry) => {
    await deleteFromJournal(e.id);
    const r = await listJournal();
    setJournal({ open: true, loading: false, ...r });
  };

  // Development only: the review without clicking, for the reference images and the browser checks.
  const playApi = useRef({ freshFrame, analyseFrame, startBrief, leaveBrief, captureForReview, act });
  useEffect(() => {
    playApi.current = { freshFrame, analyseFrame, startBrief, leaveBrief, captureForReview, act };
  });
  const playState = useRef({ briefId, tutorial, progress, reviewing });
  useEffect(() => {
    playState.current = { briefId, tutorial, progress, reviewing };
  });
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const api = {
      /** The analysis copy and masks of what the viewfinder shows now (Camera view), base64. */
      snapshot: async () => {
        const g = await playApi.current.freshFrame();
        const b = briefById("first-light")!;
        const a = g && playApi.current.analyseFrame(g, b);
        if (!a) return null;
        return { w: a.shot.w, h: a.shot.h, rgba: b64(a.shot.rgba), subject: b64(a.shot.subject), label: a.shot.label ? b64(a.shot.label) : null, doc: a.doc, facts: setupFacts(a.doc) };
      },
      /** The review this frame would get against a brief, without opening the dialog. */
      review: async (id: string) => {
        const g = await playApi.current.freshFrame();
        const b = briefById(id);
        return g && b ? playApi.current.analyseFrame(g, b)?.review ?? null : null;
      },
      start: (id: string) => {
        const b = briefById(id);
        if (b) playApi.current.startBrief(b);
        return !!b;
      },
      leave: () => playApi.current.leaveBrief(),
      /** Apply commands as the panel does (the camera glides to a new pose over about a second). */
      act: (cmds: Command[]) => {
        for (const c of cmds) playApi.current.act(c);
      },
      /** Pin the resolution at the tier's top, so captures for the reference images are reproducible. */
      fixResolution: (on: boolean) => qualityRuntime.setFixedResolution(on),
      capture: () => playApi.current.captureForReview(),
      state: () => {
        const ps = playState.current;
        return { briefId: ps.briefId, tutorial: ps.tutorial, progress: ps.progress, review: ps.reviewing ? { overall: ps.reviewing.review.overall, stars: ps.reviewing.review.stars, summary: ps.reviewing.review.summary, metrics: ps.reviewing.review.metrics.map((m) => ({ key: m.key, score: m.score, weight: m.weight, reasons: m.reasons, tip: m.tip, measured: m.measured })), saved: ps.reviewing.saved } : null };
      },
    };
    (window as unknown as { __play?: typeof api }).__play = api;
    return () => {
      delete (window as unknown as { __play?: typeof api }).__play;
    };
  }, []);

  // Development only: drive and measure the photographer from browser checks (PRD-004, Phase 7).
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const api = {
      move: (id: LightId, dir: MoveDir) => crew.move(id, dir),
      skip: () => crew.skip(),
      status: () => crew.getStatus(),
      /** The scene document now (not waiting for the save to this device). */
      doc: () => store.get().history.present,
      reduced: (on: boolean) => setReduceMotion(on),
      /** Where the photographer is (room space), their rest place, steps taken, and request-to-change times. */
      body: () => ({ x: crew.body.x, z: crew.body.z, yaw: crew.body.yaw, state: crew.body.fsm.state, steps: crew.body.steps, phase: crew.job?.phase ?? null, rest: crew.rest, timings: [...crew.timings], replans: crew.replans }),
      path: () => crew.job?.path?.points ?? null,
      /** Per-frame cost of posing the photographer (ms) and foot slip as drawn (mm); `reset` clears both. */
      stats: (reset = false) => crewDevStats(reset),
    };
    (window as unknown as { __crew?: typeof api }).__crew = api;
    return () => {
      delete (window as unknown as { __crew?: typeof api }).__crew;
    };
  }, [crew, store]);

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
      // the studio's own "Reduce motion" switch also stills the dialogs' motion (globals.css)
      data-reduce-motion={reduceMotion ? "on" : undefined}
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
        // hidden while a video is recorded: its drawing buffer is the video's shape, not the window's
        style={videoHidden ? { visibility: "hidden" } : undefined}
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
          onGalleryOpen={openGalleryWork}
          masksRef={maskFn}
          crew={crew}
          carrying={crewStatus.carrying}
          // the studio rests behind the Render dialog and behind the video editor: the turntable stops, so nothing is drawn
          tracing={rendering !== null || editorOpen}
          videoRef={videoDriver}
          videoLook={videoLook}
          videoShadow={videoShadow}
        />
        <FirstFrame onDrawn={onFirstFrame} />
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
      {/* the title: a small glass chip, readable over any room; its hint shows once per view, then folds away */}
      <div className="pointer-events-none absolute left-5 top-4 max-w-[26rem]">
        <div className="glass inline-block max-w-full rounded-2xl px-3.5 py-2">
          <h1 className="text-sm font-medium text-white">Photo Studio</h1>
          <div className="hint-fold" data-folded={!hintOn}>
            <p className="min-h-0 overflow-hidden pt-0.5 text-xs leading-snug text-white/85">
              {camMode
                ? "Looking through the camera. Set the shot, then capture."
                : `Walk the studio. Drag a softbox on the floor to light the ${product.rung === "import" ? "model" : product.name.toLowerCase()}.`}
            </p>
          </div>
        </div>
      </div>

      {/* a running brief or the tutorial stays in view while the Play card is shut */}
      {walking === null && (brief || tutorial) && openCat !== "play" && (
        <div className="absolute left-4 top-16 w-[19.5rem] max-w-[calc(100vw-2rem)] glass-card rounded-2xl p-4">
          <PlayCard
            brief={brief}
            tutorial={tutorial}
            record={brief ? (progress.briefs[brief.id] ?? null) : null}
            onOpenBriefs={() => setPicker(true)}
            onOpenJournal={() => void openJournal()}
            onLeave={leaveBrief}
          />
        </div>
      )}

      {/* the two file pickers stay mounted when the card shuts, so a chosen file always arrives */}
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

      {/* the card of the open category: only its tools, shut again when one is chosen (adjusting keeps it open) */}
      {cardCat !== null && walking === null && (
        <div
          key={cardCat}
          id={cardOpen ? "studio-flyout" : undefined}
          ref={flyoutRef}
          role="region"
          aria-label={DOCK_LABEL[cardCat]}
          aria-hidden={cardOpen ? undefined : true}
          inert={!cardOpen}
          data-state={cardOpen ? "open" : "closed"}
          onClick={onFlyoutClick}
          style={{ left: flyoutLeft, width: FLYOUT_W, transformOrigin: `${flyoutOrigin}px 100%` }}
          className="flyout glass-card absolute bottom-[5.5rem] z-10 flex max-h-[min(72vh,38rem)] max-w-[calc(100vw-2rem)] flex-col gap-4 overflow-y-auto rounded-2xl p-4"
        >
          {cardCat === "product" && (
            <>
        <section className="space-y-2" aria-label="Product">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Product</h2>
          <Tabs value={subject.id} onValueChange={(id) => act({ type: "setProduct", id: id as typeof subject.id })}>
            <TabsList aria-label="Product" className="h-auto w-full flex-wrap justify-start gap-1 rounded-xl p-1">
              {PRESET_IDS.map((id) => (
                <TabsTrigger key={id} value={id} className="h-7 flex-none px-2.5">
                  {PRESET_NAMES[id]}
                </TabsTrigger>
              ))}
              {subject.import && (
                <TabsTrigger value="import" title={subject.import.name} className="h-7 max-w-[9rem] flex-none px-2.5">
                  <span className="truncate">{subject.import.name}</span>
                </TabsTrigger>
              )}
              {subject.picture && (
                <TabsTrigger value="picture" title={subject.picture.name} className="h-7 max-w-[9rem] flex-none px-2.5">
                  <span className="truncate">{subject.picture.name}</span>
                </TabsTrigger>
              )}
            </TabsList>
          </Tabs>
          <div className="flex flex-wrap gap-1">
            <button type="button" onClick={() => pictureInput.current?.click()} disabled={pictureMsg.busy} className={`${pill(false)} border border-dashed border-white/25 disabled:opacity-40`}>
              {pictureMsg.busy ? "Opening…" : "From a picture…"}
            </button>
            <button type="button" onClick={() => fileInput.current?.click()} disabled={importing.busy} className={`${pill(false)} border border-dashed border-white/25 disabled:opacity-40`}>
              {importing.busy ? "Checking…" : "Import 3D model…"}
            </button>
          </div>
          <p className="text-[11px] leading-snug text-white/50">
            <span className="mr-1.5 rounded border border-white/25 px-1 py-px text-[10px] uppercase tracking-wider text-white/75">{RUNG_INFO[product.rung].label}</span>
            {RUNG_INFO[product.rung].limits} Real height: {product.heightCm.toFixed(1)} cm.
          </p>

          <div data-keep-open className="space-y-2">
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
              <Choice label="Make it as" options={["revolve", "card", "relief"] as const} value={subject.picture.rung} onPick={(r) => act({ type: "setPictureOptions", patch: { rung: r } })} />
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
              {subject.picture.rung === "relief" && (
                <div className="space-y-2">
                  <p className="text-[11px] leading-snug text-white/65">
                    <strong className="font-medium text-white/85">Relief: estimated depth, front only.</strong> The depth is a guess made on this device. No back, weak on glass and mirror-like things.
                  </p>
                  <Slider label="Depth strength" value={subject.picture.reliefDepth} min={0} max={1} step={0.01} onChange={(v) => act({ type: "setPictureOptions", patch: { reliefDepth: v } })} fmt={(v) => `${Math.round(v * 100)}%`} />
                  {Math.abs(doc.camera.pose.az) > 25 && (
                    <p role="status" className="rounded-md border border-amber-300/30 bg-amber-300/10 p-1.5 text-[11px] leading-snug text-amber-100">
                      The camera is {Math.abs(Math.round(doc.camera.pose.az))}° off to the side. Relief stops holding up past about 25°; go back to a front shot.
                    </p>
                  )}
                  {doc.subject.spin && (
                    <p role="status" className="rounded-md border border-amber-300/30 bg-amber-300/10 p-1.5 text-[11px] leading-snug text-amber-100">
                      The turntable is turning, so the flat back and the sides of the relief will show. Turn it off to keep to the front.
                    </p>
                  )}
                  {pictureEntryNow?.status === "ready" && !pictureEntryNow.picture.depth && (
                    <p role="alert" className="rounded-md border border-amber-300/30 bg-amber-300/10 p-1.5 text-[11px] leading-snug text-amber-100">
                      This relief has no depth estimate on this device (it came in a shared link, or was cleared), so a thin flat card is shown. Open Edit cut-out… and press Estimate depth.
                    </p>
                  )}
                </div>
              )}
              {subject.picture.rung !== "revolve" && (
                <Slider label={subject.picture.rung === "relief" ? "Slab behind the relief" : "Thickness"} value={subject.picture.thicknessMm} min={0.3} max={20} step={0.1} onChange={(v) => act({ type: "setPictureOptions", patch: { thicknessMm: v } })} fmt={(v) => `${v.toFixed(1)} mm`} />
              )}
              {subject.picture.rung !== "relief" && (
                <label className="flex items-center justify-between text-[11px] text-white/70">
                  Picture on the back too (mirrored)
                  <Checkbox checked={subject.picture.wrap} onCheckedChange={(c) => act({ type: "setPictureOptions", patch: { wrap: c === true } })} />
                </label>
              )}
              <div className="flex gap-1">
                <button type="button" onClick={() => void editCutout()} className={`${pill(false)} border border-white/10`}>Edit cut-out…</button>
                <button type="button" onClick={() => void exportProduct()} disabled={pictureMsg.busy || pictureEntryNow?.status !== "ready"} className={`${pill(false)} border border-white/10 disabled:opacity-40`}>
                  Export (.zip)
                </button>
              </div>
            </div>
          )}
          </div>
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
                <XIcon size={14} aria-hidden="true" />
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
                <XIcon size={14} aria-hidden="true" />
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
            </>
          )}
          {cardCat === "lighting" && (
            <>
        <section className="space-y-2">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Lighting setup</h2>
          <Segment
            wrap
            label="Lighting setup"
            options={Object.entries(PRESETS).map(([k, p]) => ({ key: k, label: p.label }))}
            value={preset}
            onPick={(k) => act({ type: "applyPreset", key: k })}
          />
          <p className="text-[11px] leading-snug text-white/40">
            {preset ? PRESETS[preset].blurb : "Custom setup."}
          </p>
        </section>
        <section data-keep-open className="space-y-3">
          <Tabs value={sel} onValueChange={(id) => setSel(id as LightId)}>
            <TabsList aria-label="Light" className="h-9 w-full rounded-xl">
              {LIGHT_IDS.map((id) => (
                <TabsTrigger key={id} value={id} className="gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: lights[id].accent }} />
                  {lights[id].label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <label className="flex items-center justify-between text-[11px] text-white/70">
            {L.label} light on
            <Checkbox checked={L.on} onCheckedChange={(c) => act({ type: "setLight", id: sel, patch: { on: c === true } })} />
          </label>
          <Segment
            label="Softbox shape"
            options={SHAPES}
            value={L.shape}
            onPick={(shape) => act({ type: "setLight", id: sel, patch: { shape } })}
          />
          <Slider label="Power" value={L.intensity} min={0} max={40} step={0.5} onChange={(v) => act({ type: "setLight", id: sel, patch: { intensity: v } })} />
          <Slider label="Colour temperature" value={L.temp} min={2500} max={9000} step={100} onChange={(v) => act({ type: "setLight", id: sel, patch: { temp: v } })} fmt={(v) => `${v} K`} />
          <Slider label="Softbox size" value={L.size} min={0.6} max={3.2} step={0.1} onChange={(v) => act({ type: "setLight", id: sel, patch: { size: v } })} fmt={(v) => `${v.toFixed(1)} m`} />
          <Slider label="Height" value={L.pos[1]} min={0.4} max={3.6} step={0.1} onChange={(v) => act({ type: "setLight", id: sel, patch: { y: v } })} fmt={(v) => `${v.toFixed(1)} m`} />
        </section>
        <section className="space-y-2" aria-label="Photographer">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Photographer</h2>
          <p className="text-[11px] leading-snug text-white/45">
            Ask them to move the {L.label.toLowerCase()} light. They walk over, carry it and go back behind the camera. Skip does it at once; either way it is one undo step.
            {camMode ? " They work out of shot in Camera view." : ""}
          </p>
          <div className="grid grid-cols-2 gap-1">
            {CREW_MOVES.map((m) => (
              <button key={m.dir} type="button" onClick={() => askMove(m.dir)} title={m.title} className={`${pill(false)} inline-flex items-center justify-center gap-1.5 border border-white/10`}>
                {m.dir === "left" ? <ArrowLeftIcon size={14} aria-hidden="true" /> : null}
                {m.label}
                {m.dir === "right" ? <ArrowRightIcon size={14} aria-hidden="true" /> : null}
              </button>
            ))}
          </div>
          {crewStatus.text ? (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-[11px] text-white/75" role="status">
              <span>{crewStatus.text}…</span>
              {crewStatus.pending ? (
                <button type="button" onClick={() => crew.skip()} className={`${pill(false)} border border-white/15`}>
                  Skip
                </button>
              ) : null}
            </div>
          ) : crewNote ? (
            <p className="text-[11px] leading-snug text-amber-100/80" role="status">{crewNote}</p>
          ) : null}
          <label className="flex items-center justify-between text-[11px] text-white/70">
            Reduce motion (they appear instead of walking)
            <Checkbox checked={reduceMotion} onCheckedChange={(c) => chooseReduceMotion(c === true)} />
          </label>
        </section>
            </>
          )}
          {cardCat === "set" && (
            <>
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
              <Checkbox checked={doc.set.props} onCheckedChange={(c) => act({ type: "setSet", patch: { props: c === true } })} /> Props
            </label>
            <label className="flex items-center gap-1.5">
              <Checkbox checked={doc.subject.spin} onCheckedChange={(c) => act({ type: "setSpin", spin: c === true })} /> Turntable
            </label>
            <label className="flex items-center gap-1.5" title="Black cards beside the bottle give dark glass with bright edge lines">
              <Checkbox checked={doc.set.cards} onCheckedChange={(c) => act({ type: "setSet", patch: { cards: c === true } })} /> Black cards
            </label>
          </div>
        </section>
            </>
          )}
          {cardCat === "camera" && (
            <>
              {camMode && (
          <section className="space-y-3">
            <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Shots</h2>
            <Segment
              wrap
              label="Shots"
              options={SHOTS.map((x) => ({ key: x.key, label: x.label }))}
              value={shot}
              onPick={(k) => act({ type: "goShot", shot: k })}
            />
            <p className="text-[11px] leading-snug text-white/40">
              {shot ? SHOTS.find((s) => s.key === shot)!.blurb : "Custom camera position."}
            </p>
            <Slider label="Angle around the set" value={pose.az} min={-95} max={95} step={1} onChange={(v) => act({ type: "setPose", patch: { az: v } })} fmt={(v) => `${v.toFixed(0)}°`} />
            <Slider label="Lens height" value={pose.h} min={0.2} max={4.4} step={0.05} onChange={(v) => act({ type: "setPose", patch: { h: v } })} fmt={(v) => `${v.toFixed(2)} m`} />
            <Slider label="Distance" value={pose.dist} min={0.1} max={9} step={0.1} onChange={(v) => act({ type: "setPose", patch: { dist: v } })} fmt={(v) => `${v.toFixed(1)} m`} />
            <label className="flex items-center justify-between text-[11px] text-white/70">
              Slow sweep
              <Checkbox checked={sweep} onCheckedChange={(c) => toggleSweep(c === true)} />
            </label>
          </section>
              )}
        <section className="space-y-3">
          <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Exposure and lens</h2>
          <Slider label="Exposure" value={ev} min={-2} max={2} step={0.1} onChange={(v) => act({ type: "setExposure", ev: v })} fmt={(v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)} EV`} />
          <Slider label="Focal length" value={focal} min={24} max={135} step={1} onChange={(v) => act({ type: "setPose", patch: { focal: v } })} fmt={(v) => `${Math.round(v)} mm`} />
          <Slider label="Aperture" value={aperture} min={1.4} max={16} step={0.1} onChange={(v) => act({ type: "setPose", patch: { aperture: v } })} fmt={(v) => `f/${v.toFixed(1)}`} />
          <Segment
            label="Picture shape"
            options={(Object.keys(ASPECTS) as Aspect[]).map((x) => ({ key: x, label: x }))}
            value={aspect}
            onPick={(x) => act({ type: "setAspect", aspect: x })}
          />
          <div>
            <div className="mb-1 text-[11px] text-white/60">Quality</div>
            <Segment
              label="Quality"
              options={QUALITY_SETTINGS.map((q) => ({ key: q, label: QUALITY_LABEL[q] }))}
              value={doc.quality}
              onPick={(q) => act({ type: "setQuality", quality: q })}
            />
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
            </>
          )}
          {cardCat === "walk" && !camMode && (
          <section className="space-y-2">
            <h2 className="text-[10px] uppercase tracking-[0.18em] text-white/40">Walk the studio</h2>
            <div className="flex flex-wrap items-start gap-1">
              <Segment
                wrap
                label="Views"
                className="w-auto"
                options={VIEWS.map((v) => ({ key: v.key, label: v.label }))}
                value={tour ? null : doc.camera.view}
                onPick={(view) => act({ type: "setView", view })}
              />
              <Toggle size="sm" variant="outline" pressed={tour} onPressedChange={(on) => setTour(on)}>
                {tour ? "Stop tour" : "Auto tour"}
              </Toggle>
            </div>
            <button type="button" onClick={startWalk} className={`${pill(false)} w-full border border-white/20 bg-white/[0.06]`}>
              Walk in first person
            </button>
            <p className="text-[11px] leading-snug text-white/40">
              Drag to orbit, right-drag to pan, scroll to move in. Rise above the ceiling for a plan view. Or walk the room at eye height:
              W A S D or the arrow keys, the mouse to look, Shift to hurry, Esc to stop.
            </p>
            {GALLERY.length > 0 && (
              <div className="space-y-1.5 border-t border-white/10 pt-3">
                <h3 className="text-[10px] uppercase tracking-[0.18em] text-white/40">{GALLERY_NAME.name} · on the front wall</h3>
                <p className="text-[11px] italic leading-snug text-white/60">{GALLERY_NAME.line}</p>
                <ul className="space-y-1" aria-label="Photographs on the front wall">
                  {GALLERY.map((w) => (
                    <li key={w.id}>
                      <button
                        type="button"
                        title={w.alt}
                        onClick={() => {
                          act({ type: "setView", view: "gallery" });
                          openGalleryWork(w.id);
                        }}
                        className="w-full rounded-lg border border-white/10 px-2.5 py-1.5 text-left text-[12px] leading-snug text-white/85 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                      >
                        <span className="block text-white">{w.name}</span>
                        <span className="block text-white/55">
                          {w.title}, {w.year}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] leading-snug text-white/40">{GALLERY_NAME.short} Historical photographs, hung to honour their makers{MAKER ? ", and last in the line the person who built this studio" : ""}. Choose one, or click it on the wall, to read about it.</p>
              </div>
            )}
          </section>
          )}
          {cardCat === "play" && (
            <PlayCard
              brief={brief}
              tutorial={tutorial}
              record={brief ? (progress.briefs[brief.id] ?? null) : null}
              onOpenBriefs={() => setPicker(true)}
              onOpenJournal={() => void openJournal()}
              onLeave={leaveBrief}
            />
          )}
          {cardCat === "share" && (
            <>
        <section data-keep-open className="space-y-2" aria-label="Share">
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
        <section data-keep-open className="space-y-2 border-t border-white/10 pt-3">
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
                <XIcon size={14} aria-hidden="true" />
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
            </>
          )}
        </div>
      )}

      {/* the dock: the categories, the view switch, and in Camera view the capture buttons */}
      {walking === null && (
        <div className={`absolute bottom-5 flex w-max flex-col items-center gap-2 transition-[left,translate,max-width] duration-[650ms] ease-[cubic-bezier(0.65,0,0.35,1)] motion-reduce:transition-none ${camMode ? "left-[4.5rem] max-w-[calc(100vw-4.5rem-15.5rem)] translate-x-0" : "left-1/2 max-w-[calc(100vw-2rem)] -translate-x-1/2"}`}>
          {camMode && renderAvail && !renderAvail.ok ? (
            <p id="render-unavailable" role="note" className="max-w-[34rem] rounded-xl bg-black/65 px-3 py-1.5 text-center text-[11px] leading-snug text-amber-100/90 backdrop-blur">
              {renderAvail.reason}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-center">
            <div ref={dockRef}>
              <Dock cat={openCat} camMode={camMode} onToggle={toggleCat} itemRef={(id, el) => { dockButtons.current[id] = el; }} playActive={!!(brief || tutorial)}>
                <Tabs value={camMode ? "camera" : "studio"} onValueChange={(mode) => act({ type: "setMode", mode: mode as "studio" | "camera" })}>
                  <TabsList aria-label="View" className="h-10 rounded-xl p-1">
                    <TabsTrigger value="studio" className="px-3">Studio</TabsTrigger>
                    <TabsTrigger value="camera" className="px-3">Camera</TabsTrigger>
                  </TabsList>
                </Tabs>
              </Dock>
            </div>
          {/* the capture buttons stay mounted and grow out of the dock when Camera view opens, so the dock slides over smoothly instead of jumping */}
          <div className="capture-wrap" data-open={camMode} aria-hidden={!camMode} inert={!camMode}>
          <div className="flex shrink-0 items-center gap-2 whitespace-nowrap pl-2">
          {brief ? (
            // a brief: the capture is reviewed (the review can download it or keep it in the Journal)
            <Button type="button" variant="light" onClick={() => void captureForReview()} className="h-11 rounded-full px-6 text-sm">
              Capture for review
            </Button>
          ) : (
            // the sandbox: nothing is scored
            <>
              <Button type="button" variant="light" onClick={() => void capture()} className="h-11 rounded-full px-6 text-sm">
                Capture PNG
              </Button>
              <Button type="button" variant="glass" onClick={() => void saveSandboxShot()} className="h-11 rounded-full px-4 text-sm">
                Save to Journal
              </Button>
            </>
          )}
          {/* an optional, slower, path-traced still of the set. Never scored, in a brief or out of one. */}
          <Button
            type="button"
            variant="glass"
            onClick={openRender}
            disabled={!renderAvail?.ok}
            aria-describedby={renderAvail && !renderAvail.ok ? "render-unavailable" : undefined}
            title={renderAvail?.ok ? `${RENDER_LABEL}. Slower than a capture; it is not scored.` : renderAvail ? renderAvail.reason : "Checking whether this browser can make a Render…"}
            className="h-11 rounded-full px-4 text-sm disabled:cursor-not-allowed disabled:opacity-55"
          >
            Render…
          </Button>
          {/* a video of the product turning, recorded frame by frame (PRD-007). Never scored. */}
          <Button
            type="button"
            variant="glass"
            onClick={() => setVideoOpen(true)}
            disabled={performing}
            title="A video: the turntable's turn, the camera gliding through shots, or your own moves, recorded frame by frame at Cinema quality. It is not scored."
            className="h-11 rounded-full px-4 text-sm"
          >
            Video…
          </Button>
          </div>
          </div>
          </div>
        </div>
      )}
      {shotMsg && (
        <p role="status" className="absolute bottom-20 left-1/2 -translate-x-1/2 rounded-full bg-black/65 px-4 py-2 text-[12px] text-white/90 backdrop-blur">
          {shotMsg}
        </p>
      )}

      {dropping && (
        <div className="pointer-events-none absolute inset-3 grid place-items-center rounded-2xl border-2 border-dashed border-white/50 bg-black/50 text-sm text-white/90">
          Drop a picture to make a product from it, or a .glb or .gltf to put it on the turntable. It stays on this device.
        </div>
      )}

      {/* every dialog comes and goes with the same motion (ui/presence.tsx) */}
      <Presence>{picker && <BriefPicker briefs={BRIEFS} progress={progress} onStart={startBrief} onClose={() => setPicker(false)} />}</Presence>
      <Presence>
      {reviewing && (
        <ReviewDialog
          brief={reviewing.brief}
          review={reviewing.review}
          imageUrl={reviewing.url}
          tutorialDone={reviewing.tutorialDone}
          saved={reviewing.saved}
          onSave={() => void saveReview()}
          onDownload={() => downloadBlob(reviewing.png, shotName())}
          onClose={closeReview}
        />
      )}
      </Presence>
      <Presence>
      {rendering && renderAvail?.ok && (
        <Suspense fallback={null}>
          <RenderDialog
            doc={rendering.doc}
            mood={room.mood}
            order={renderAvail.order}
            frameShare={rendering.frameShare}
            product={product.name}
            onDownload={downloadBlob}
            onKeep={keepRender}
            onClose={() => setRendering(null)}
          />
        </Suspense>
      )}
      </Presence>
      {/* the user's moves are being recorded (PRD-007 stage 3): the dialog is out of the way, and this says so */}
      {performing ? (
        <div role="status" className="glass fixed left-1/2 top-4 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full py-1.5 pl-4 pr-1.5 text-[13px] text-white" data-performing>
          <RecordIcon size={14} weight="fill" className="animate-pulse text-red-400 motion-reduce:animate-none" aria-hidden="true" />
          <span>
            Recording your moves <span className="font-mono tabular-nums text-white/80">{Math.floor(performSecs)} s of {MOVES_MAX_SECONDS}</span>
          </span>
          <span className="text-white/55">Choose shots, move the sliders, turn the turntable.</span>
          <Button type="button" variant="glass" onClick={() => stopPerforming(true)} className="h-8 rounded-full px-3 text-[12px]" data-perform-stop>
            Stop
          </Button>
          <Button type="button" variant="glass" onClick={() => stopPerforming(false)} className="h-8 rounded-full px-3 text-[12px] text-white/70">
            Discard
          </Button>
        </div>
      ) : null}
      <Presence>
      {videoOpen && (
        <Suspense fallback={null}>
          <VideoDialog
            aspect={aspect}
            product={product.name}
            run={runVideo}
            kind={videoKind}
            onKind={setVideoKind}
            shots={SHOTS.map((x) => ({ key: x.key, label: x.label, pose: shotPose(x, frameOf(product)) }))}
            moves={moves}
            onPerform={startPerforming}
            onDownload={downloadBlob}
            onEdit={(clip) => {
              // the recording goes over in this page's memory, and is checked again by the editor (RULES 28)
              if (clip) handOver(clip.blob, clip.name);
              setVideoOpen(false);
              router.push(EDITOR_PATH);
            }}
            onClose={() => setVideoOpen(false)}
          />
        </Suspense>
      )}
      </Presence>
      <Presence>
      {journal.open && (
        <JournalDialog
          entries={journal.entries}
          skipped={journal.skipped}
          loading={journal.loading}
          onExport={(e) => downloadBlob(e.png, exportName(e))}
          onUse={useJournalSetup}
          onDelete={(e) => void deleteJournalEntry(e)}
          onClose={() => setJournal((j) => ({ ...j, open: false }))}
        />
      )}
      </Presence>

      <Presence>
      {editor && (
        <PictureEditor
          session={editor}
          onClose={() => setEditor(null)}
          onPlace={(ref, notes) => {
            setEditor(null);
            // Restoring a picture product the setup names but this device lacks: keep the setup's choices.
            const was = missingPicture();
            const placed = was ? { ...ref, rung: was.rung, heightCm: was.heightCm, material: was.material, thicknessMm: was.thicknessMm, wrap: was.wrap, reliefDepth: was.reliefDepth } : ref;
            act({ type: "setPicture", ref: placed });
            setPictureMsg({ busy: false, error: null, notes: was ? [...notes, `Put in place of “${was.name}” with the setup's rung, size and material.`] : notes });
          }}
        />
      )}
      </Presence>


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
            <XIcon size={14} aria-hidden="true" />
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

      {/* the card for a framed photograph: its picture, credit and licence (PRD-006) */}
      <Presence>{galleryWork && <GalleryCard id={galleryWork} onClose={closeGalleryWork} />}</Presence>

      {PerfOverlay && (
        <Suspense fallback={null}>
          <PerfOverlay />
        </Suspense>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Play helpers (Phase 6)                                              */
/* ------------------------------------------------------------------ */

/** The review works on a copy this size on its long side (PRD-003: "about 512 px"). */
const ANALYSIS_SIZE = 512;

interface ReviewState {
  brief: Brief;
  review: Review;
  url: string;
  png: Blob;
  thumb: Blob;
  width: number;
  height: number;
  /** The setup at the moment of capture, kept with the shot if it goes into the Journal. */
  doc: StudioDoc;
  saved: "no" | "saving" | "yes" | string;
  tutorialDone: boolean;
}

/** The four requests the photographer takes, as the panel shows them. */
const CREW_MOVES: { dir: MoveDir; label: string; title: string }[] = [
  { dir: "left", label: "Camera left", title: "15° round the subject, to the camera's left" },
  { dir: "right", label: "Camera right", title: "15° round the subject, to the camera's right" },
  { dir: "closer", label: "Closer", title: "0.5 m toward the subject" },
  { dir: "further", label: "Further", title: "0.5 m away from the subject" },
];

/** This device's display preferences (not the setup): read strictly (RULES 28). */
const PREFS_KEY = "three-lab.studio.prefs.v1";
function readReduceMotion(): boolean {
  try {
    const t = localStorage.getItem(PREFS_KEY);
    if (t && t.length < 256) {
      const p = JSON.parse(t) as unknown;
      if (p && typeof p === "object" && (p as { v?: unknown }).v === 1 && typeof (p as { reduceMotion?: unknown }).reduceMotion === "boolean") return (p as { reduceMotion: boolean }).reduceMotion;
    }
  } catch {
    /* blocked or junk: fall back to the system setting */
  }
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function playStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
const toBlob = (c: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, quality));
/** The Journal's preview: at most 320 px on its long side, JPEG. */
function makeThumb(src: HTMLCanvasElement): Promise<Blob | null> {
  const k = Math.min(1, 320 / Math.max(src.width, src.height));
  const t = document.createElement("canvas");
  t.width = Math.max(1, Math.round(src.width * k));
  t.height = Math.max(1, Math.round(src.height * k));
  const g = t.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, t.width, t.height);
  return toBlob(t, "image/jpeg", 0.85);
}
/** Resolves after `n` animation frames: time for React to commit and the canvas to draw. */
function animationFrames(n: number): Promise<void> {
  return new Promise((resolve) => {
    const step = (k: number) => (k <= 0 ? resolve() : requestAnimationFrame(() => step(k - 1)));
    step(n);
  });
}

function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
/** Development tools only: bytes as base64. */
function b64(bytes: Uint8Array | Uint8ClampedArray): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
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
