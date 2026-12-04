"use client";

/**
 * "Your product" (PRD-005 R2–R7): the picture on the left with the cut-out tools, the 3D object
 * it makes on the right, the suggested rung and why, and the settings. Placing it stores the
 * picture on this device and puts the product on the turntable.
 *
 * The cut-out never blocks: whatever is kept when the user presses the button is used.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { usePresenceClosing } from "@/components/ui/presence";
import { Segment, LabeledSlider as Slider } from "@/components/StudioControls";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Slider as UiSlider } from "@/components/ui/slider";
import { Canvas } from "@react-three/fiber";
import { Environment, Lightformer, OrbitControls } from "@react-three/drei";
import {
  importMaxHeightCm,
  PICTURE_MATERIALS,
  pictureDefaults,
  PRODUCT_LIMITS,
  RUNG_INFO,
  type PictureMaterial,
  type PictureRef,
  type PictureRung,
} from "../catalog";
import { PictureMesh } from "./PictureMesh";
import { ReliefPanel } from "./ReliefPanel";
import type { DepthMap } from "../../relief/depthMap";
import type { PictureLook } from "./pictureGeometry";
import { savePicture, type OpenPicture } from "./pictureModel";
import { applyMask, brushStroke, DEFAULT_TOLERANCE, floodRemove, fullMask, maskFromAlpha, removeBackground, type Mask, type Raster } from "./raster";
import { analyse } from "./silhouette";

export interface EditorSession {
  name: string;
  original: Raster;
  /** Where the editor starts: the picture's own transparency, a stored cut-out, or everything kept. */
  startMask: Mask;
  hadCutout: boolean;
  /** Notes about how the picture was opened (reduced in size, for example). */
  notes: string[];
  /** When re-editing a product already on the turntable. */
  current?: PictureRef;
  /** Relief: the depth already estimated for this picture on this device. */
  depth?: DepthMap | null;
}

type Tool = "remove" | "erase" | "restore";
const MATERIAL_LABEL: Record<PictureMaterial, string> = { plastic: "Plastic", glass: "Glass", metal: "Metal", matte: "Matte", paper: "Paper", fabric: "Fabric" };
const HISTORY = 20;

/** Draw the picture: kept pixels as they are, removed ones faint, over a chequerboard (CSS). */
function paint(canvas: HTMLCanvasElement, img: Raster, mask: Mask) {
  const g = canvas.getContext("2d");
  if (!g) return;
  const out = new ImageData(img.width, img.height);
  const s = img.data, d = out.data;
  for (let i = 0; i < mask.length; i++) {
    const o = i * 4;
    d[o] = s[o];
    d[o + 1] = s[o + 1];
    d[o + 2] = s[o + 2];
    d[o + 3] = mask[i] ? s[o + 3] : s[o + 3] * 0.16;
  }
  g.putImageData(out, 0, 0);
}

export function PictureEditor({ session, onPlace, onClose }: { session: EditorSession; onPlace: (ref: PictureRef, notes: string[]) => void; onClose: () => void }) {
  const { original: img } = session;
  const [mask, setMask] = useState<Mask>(() => Uint8Array.from(session.startMask));
  const history = useRef<Mask[]>([]);
  const working = useRef<Mask | null>(null);
  const last = useRef<[number, number] | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<Tool>(session.hadCutout || session.current ? "erase" : "remove");
  const [tolerance, setTolerance] = useState(DEFAULT_TOLERANCE);
  const [brush, setBrush] = useState(() => Math.max(2, Math.round(Math.max(img.width, img.height) * 0.012)));
  const [cursor, setCursor] = useState<{ x: number; y: number; scale: number } | null>(null);
  const heightId = useId();
  const [undoCount, setUndoCount] = useState(0);

  const cur = session.current;
  const [rungChoice, setRungChoice] = useState<PictureRung | null>(cur ? cur.rung : null);
  const [material, setMaterial] = useState<PictureMaterial | null>(cur ? cur.material : null);
  const [height, setHeight] = useState<number | null>(cur ? cur.heightCm : null);
  const [thickness, setThickness] = useState(cur ? cur.thicknessMm : 2);
  const [wrap, setWrap] = useState(cur ? cur.wrap : true);
  const [depth, setDepth] = useState<DepthMap | null>(session.depth ?? null);
  const [reliefDepth, setReliefDepth] = useState(cur ? cur.reliefDepth : 0.35);
  const [triangles, setTriangles] = useState<number | null>(null);
  const onRelief = useCallback((st: { triangles: number } | null) => setTriangles(st ? st.triangles : null), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // the cut-out and its analysis follow every committed edit
  const picture: OpenPicture = useMemo(() => {
    const cutout = applyMask(img, mask);
    const m = maskFromAlpha(cutout);
    return { name: session.name, original: img, cutout, mask: m, silhouette: analyse(cutout, m), depth };
  }, [img, mask, session.name, depth]);
  const s = picture.silhouette;
  const rung: PictureRung = rungChoice ?? s.suggestion;
  const aspect = rung === "revolve" ? s.aspect : s.cardAspect;
  const defaults = pictureDefaults(rung, aspect);
  const maxH = importMaxHeightCm(aspect);
  const look: PictureLook = {
    rung,
    material: material ?? defaults.material,
    heightCm: Math.min(height ?? defaults.heightCm, maxH),
    thicknessMm: thickness,
    wrap,
    reliefDepth,
  };

  useEffect(() => {
    if (canvas.current) paint(canvas.current, img, mask);
  }, [img, mask]);

  const commit = (next: Mask) => {
    history.current.push(mask);
    if (history.current.length > HISTORY) history.current.shift();
    setUndoCount(history.current.length);
    setMask(next);
  };
  const undo = () => {
    const prev = history.current.pop();
    if (!prev) return;
    setUndoCount(history.current.length);
    setMask(prev);
  };
  const toImage = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * img.width, ((e.clientY - r.top) / r.height) * img.height];
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = toImage(e);
    if (tool === "remove") {
      const next = Uint8Array.from(mask);
      if (floodRemove(img, next, x, y, tolerance) > 0) commit(next);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    working.current = Uint8Array.from(mask);
    last.current = [x, y];
    brushStroke(working.current, img.width, img.height, x, y, x, y, brush, tool === "erase" ? 0 : 1);
    if (canvas.current) paint(canvas.current, img, working.current);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setCursor({ x: e.clientX - r.left, y: e.clientY - r.top, scale: r.width / img.width });
    const w = working.current, l = last.current;
    if (!w || !l) return;
    const [x, y] = toImage(e);
    brushStroke(w, img.width, img.height, l[0], l[1], x, y, brush, tool === "erase" ? 0 : 1);
    last.current = [x, y];
    if (canvas.current) paint(canvas.current, img, w);
  };
  const onUp = () => {
    const w = working.current;
    working.current = null;
    last.current = null;
    if (w) commit(w);
  };

  const place = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!s.ok) {
        setError("Nothing is left to make a product from. Undo, or start again.");
        return;
      }
      if (rung === "relief" && !depth) {
        setError("Relief needs its depth estimate. Press Estimate depth first, or choose Card or Revolve.");
        return;
      }
      const { key, stored } = await savePicture(picture);
      const ref: PictureRef = {
        key,
        name: session.name,
        rung,
        suggested: s.suggestion,
        heightCm: Math.round(look.heightCm * 10) / 10,
        aspect: Math.max(PRODUCT_LIMITS.picture.aspect[0], Math.min(PRODUCT_LIMITS.picture.aspect[1], s.aspect)),
        cardAspect: Math.max(PRODUCT_LIMITS.picture.aspect[0], Math.min(PRODUCT_LIMITS.picture.aspect[1], s.cardAspect)),
        material: look.material,
        thicknessMm: thickness,
        wrap,
        reliefDepth,
      };
      onPlace(ref, stored ? [] : ["It could not be stored on this device, so it will be gone when the page is reloaded."]);
    } catch {
      setError("The product could not be made from this picture.");
    } finally {
      setBusy(false);
    }
  };

  // comes and goes with the app's dialog motion (ui/presence.tsx); while closing it ignores Escape
  const closing = usePresenceClosing();
  useEffect(() => {
    if (closing) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose, closing]);

  // the picture is shown as large as fits (at most 560 px); on a narrow screen it shrinks to the width there is
  const fit = Math.min(560 / img.width, 560 / img.height);
  const dispW = Math.round(img.width * fit);

  return (
    <div role="dialog" aria-modal="true" aria-label="Your product" className="dark dialog-backdrop absolute inset-0 z-20 grid place-items-center bg-black/70 p-2 backdrop-blur-sm sm:p-4">
      <div className="dialog-panel flex max-h-full w-full max-w-[1120px] flex-col gap-4 overflow-auto rounded-2xl border border-white/10 bg-neutral-950/95 p-3 text-white sm:p-4 lg:flex-row">
        {/* the picture and the cut-out tools */}
        <section className="flex min-w-0 flex-1 flex-col gap-3" aria-label="Cut-out">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="min-w-0 text-base font-medium [overflow-wrap:anywhere]">Your product: {session.name}</h2>
            <span className="shrink-0 whitespace-nowrap text-[11px] text-white/45">{img.width} × {img.height} px</span>
          </div>
          <div
            className="relative mx-auto w-full overflow-hidden rounded-lg border border-white/10"
            style={{
              maxWidth: dispW,
              aspectRatio: `${img.width} / ${img.height}`,
              backgroundColor: "#d8d8d8",
              backgroundImage: "linear-gradient(45deg,#b8b8b8 25%,transparent 25%,transparent 75%,#b8b8b8 75%),linear-gradient(45deg,#b8b8b8 25%,transparent 25%,transparent 75%,#b8b8b8 75%)",
              backgroundSize: "16px 16px",
              backgroundPosition: "0 0,8px 8px",
            }}
          >
            <canvas
              ref={canvas}
              width={img.width}
              height={img.height}
              aria-label="The picture. Removed parts are shown faint."
              className={`block h-full w-full touch-none ${tool === "remove" ? "cursor-crosshair" : "cursor-none"}`}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerLeave={() => setCursor(null)}
            />
            {tool !== "remove" && cursor && (
              <span
                className="pointer-events-none absolute rounded-full border border-white shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
                style={{ left: cursor.x - brush * cursor.scale, top: cursor.y - brush * cursor.scale, width: brush * cursor.scale * 2, height: brush * cursor.scale * 2 }}
              />
            )}
          </div>
          <Segment
            wrap
            label="Cut-out tool"
            value={tool}
            onPick={setTool}
            options={[
              { key: "remove", label: "Click to remove colour" },
              { key: "erase", label: "Brush: erase" },
              { key: "restore", label: "Brush: restore" },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const next = Uint8Array.from(mask);
                if (removeBackground(img, next, tolerance) > 0) commit(next);
              }}
            >
              Remove background
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={undo} disabled={!undoCount}>
              Undo
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => commit(session.hadCutout ? maskFromAlpha(img) : fullMask(img))}>
              Start again
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Slider label="Colour tolerance" value={tolerance} min={0} max={100} step={1} onChange={setTolerance} fmt={(v) => String(Math.round(v))} />
            <Slider label="Brush size" value={brush} min={1} max={Math.max(8, Math.round(Math.max(img.width, img.height) / 10))} step={1} onChange={setBrush} fmt={(v) => `${Math.round(v)} px`} />
          </div>
          <p className="text-[11px] leading-snug text-white/45">
            {session.hadCutout
              ? "This picture has its own transparent background, which is used as the cut-out. Brush to tidy the edges if you need to."
              : "This picture has no transparent background. Press Remove background for a plain one, or click the background to remove that colour; brush the edges by hand. A light product on a light background: keep the tolerance low and brush back anything lost."}{" "}
            Removed parts show faint. Nothing leaves this device.
          </p>
          {session.notes.map((n) => (
            <p key={n} className="text-[11px] text-white/45">{n}</p>
          ))}
        </section>

        {/* what it makes, and the settings */}
        <section className="flex w-full shrink-0 flex-col gap-3 lg:w-[360px]" aria-label="What it makes">
          <div className="relative h-[220px] shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#2a2a2e] sm:h-[300px]">
            <Canvas frameloop="demand" dpr={[1, 2]} camera={{ position: [1.4, 0.9, 2.2], fov: 32, near: 0.01, far: 50 }} gl={{ antialias: true }}>
              <Environment resolution={128} frames={1}>
                <Lightformer form="rect" intensity={3} position={[-2.5, 2, 2]} scale={[2, 2, 1]} />
                <Lightformer form="rect" intensity={1.2} position={[2.5, 1, 2]} scale={[2, 2, 1]} />
                <Lightformer form="rect" intensity={2} position={[0, 3, -2]} scale={[3, 1, 1]} />
              </Environment>
              <ambientLight intensity={0.25} />
              <directionalLight position={[-2, 3, 3]} intensity={1.6} />
              {s.ok && (
                <group position={[0, -0.5, 0]}>
                  <PictureMesh picture={picture} look={{ ...look, heightCm: look.heightCm }} onRelief={onRelief} />
                </group>
              )}
              <OrbitControls makeDefault target={[0, 0, 0]} enablePan={false} minDistance={1} maxDistance={6} />
            </Canvas>
            <span className="pointer-events-none absolute bottom-2 left-2 text-[10px] text-white/50">Drag to turn it</span>
          </div>

          <div className="rounded-lg border border-white/10 bg-white/5 p-2.5 text-[11px] leading-snug" aria-live="polite">
            <div className="mb-1 text-white/85">
              Suggested: <strong>{RUNG_INFO[s.suggestion].label}</strong>
            </div>
            <ul className="list-disc space-y-0.5 pl-4 text-white/60">
              {s.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            {s.ok && (
              <div className="mt-1.5 font-mono text-[10px] text-white/40 [overflow-wrap:anywhere]">
                symmetry {s.symmetry.toFixed(2)} · lean {s.tiltDeg.toFixed(1)}° · solid {s.solidity.toFixed(2)} · holes {s.holes.toFixed(3)} · parts {s.parts} · shading {s.shading.toFixed(2)}
              </div>
            )}
          </div>

          <div className="text-[11px] text-white/60">
            Make it as
            <Segment
              className="mt-1 [&_[data-slot=toggle-group-item]]:h-auto [&_[data-slot=toggle-group-item]]:min-h-9 [&_[data-slot=toggle-group-item]]:py-1"
              label="Make it as"
              value={rung}
              onPick={setRungChoice}
              options={(["revolve", "card", "relief"] as const).map((r) => ({
                key: r,
                label: (
                  <span className="flex flex-col items-center leading-tight">
                    {RUNG_INFO[r].label}
                    {r === s.suggestion ? <span className="text-[9px] font-normal uppercase tracking-wider opacity-70">suggested</span> : null}
                  </span>
                ),
              }))}
            />
            <p className="mt-1.5 text-[11px] leading-snug text-white/45">{RUNG_INFO[rung].limits}</p>
          </div>
          {rung === "relief" && <ReliefPanel original={img} depth={depth} onDepth={(d) => setDepth(d)} strength={reliefDepth} onStrength={setReliefDepth} triangles={triangles} />}

          <div className="text-[11px] text-white/60">
            Made of (your choice; it is not guessed from the picture)
            <Segment
              wrap
              className="mt-1"
              label="Made of"
              value={look.material}
              onPick={setMaterial}
              options={PICTURE_MATERIALS.map((m) => ({ key: m, label: MATERIAL_LABEL[m] }))}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-end justify-between gap-2 text-[11px] text-white/60">
              <span id={heightId}>Real height</span>
              <span className="flex items-center gap-1.5">
                <Input
                  type="number"
                  min={PRODUCT_LIMITS.picture.heightCm[0]}
                  max={maxH}
                  step={0.1}
                  value={Number(look.heightCm.toFixed(1))}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) setHeight(Math.max(PRODUCT_LIMITS.picture.heightCm[0], Math.min(maxH, v)));
                  }}
                  aria-label="Real height in centimetres"
                  className="h-7 w-[4.5rem] px-2 text-right font-mono text-xs md:text-xs"
                />
                cm
              </span>
            </div>
            <UiSlider
              min={PRODUCT_LIMITS.picture.heightCm[0]}
              max={maxH}
              step={0.1}
              value={[look.heightCm]}
              onValueChange={(v) => setHeight(v[0])}
              aria-labelledby={heightId}
              aria-valuetext={`${look.heightCm.toFixed(1)} cm`}
            />
            <p className="text-[11px] text-white/40">{(look.heightCm * aspect).toFixed(1)} cm wide. Up to {maxH.toFixed(1)} cm tall fits the turntable.</p>
          </div>

          {rung !== "revolve" && (
            <Slider label={rung === "relief" ? "Slab behind the relief" : "Thickness"} value={thickness} min={PRODUCT_LIMITS.picture.thicknessMm[0]} max={20} step={0.1} onChange={setThickness} fmt={(v) => `${v.toFixed(1)} mm`} />
          )}
          {rung !== "relief" && (
            <label className="flex items-center justify-between gap-3 text-[11px] text-white/70">
              Picture on the back too (mirrored)
              <Checkbox checked={wrap} onCheckedChange={(c) => setWrap(c === true)} />
            </label>
          )}

          {error && <p role="alert" className="rounded-lg border border-red-300/30 bg-red-400/10 p-2 text-[11px] text-red-100">{error}</p>}
          <div className="mt-auto flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" onClick={place} disabled={busy || !s.ok} className="min-w-0 flex-1">
              {busy ? "Placing…" : session.current ? "Update the product" : "Put it on the turntable"}
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}
