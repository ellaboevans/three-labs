"use client";

/**
 * "Your product" (PRD-005 R2–R7): the picture on the left with the cut-out tools, the 3D object
 * it makes on the right, the suggested rung and why, and the settings. Placing it stores the
 * picture on this device and puts the product on the turntable.
 *
 * The cut-out never blocks: whatever is kept when the user presses the button is used.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePresenceClosing } from "@/components/ui/presence";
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

const pill = (active: boolean) => `rounded-lg px-2.5 py-1.5 text-xs transition ${active ? "bg-white text-black" : "text-white/70 hover:bg-white/10"}`;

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
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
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
    setCursor({ x: e.clientX - r.left, y: e.clientY - r.top });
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

  // the picture is shown as large as fits beside the panel
  const fit = Math.min(560 / img.width, 560 / img.height);
  const dispW = Math.round(img.width * fit), dispH = Math.round(img.height * fit);
  const brushPx = brush * fit;

  return (
    <div role="dialog" aria-modal="true" aria-label="Your product" className="dialog-backdrop absolute inset-0 z-20 grid place-items-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="dialog-panel flex max-h-full w-full max-w-[1120px] gap-4 overflow-auto rounded-2xl border border-white/10 bg-neutral-950/95 p-4 text-white">
        {/* the picture and the cut-out tools */}
        <section className="flex min-w-0 flex-col gap-3" aria-label="Cut-out">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base font-medium">Your product: {session.name}</h2>
            <span className="text-[11px] text-white/45">{img.width} × {img.height} px</span>
          </div>
          <div
            className="relative self-center overflow-hidden rounded-lg border border-white/10"
            style={{
              width: dispW,
              height: dispH,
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
              className={`block h-full w-full ${tool === "remove" ? "cursor-crosshair" : "cursor-none"}`}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerLeave={() => setCursor(null)}
            />
            {tool !== "remove" && cursor && (
              <span
                className="pointer-events-none absolute rounded-full border border-white shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
                style={{ left: cursor.x - brushPx, top: cursor.y - brushPx, width: brushPx * 2, height: brushPx * 2 }}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {([["remove", "Click to remove colour"], ["erase", "Brush: erase"], ["restore", "Brush: restore"]] as const).map(([t, label]) => (
              <button key={t} type="button" aria-pressed={tool === t} onClick={() => setTool(t)} className={`${pill(tool === t)} border border-white/10`}>
                {label}
              </button>
            ))}
            <button type="button" onClick={() => {
              const next = Uint8Array.from(mask);
              if (removeBackground(img, next, tolerance) > 0) commit(next);
            }} className={`${pill(false)} border border-white/10`}>
              Remove background
            </button>
            <button type="button" onClick={undo} disabled={!undoCount} className={`${pill(false)} border border-white/10 disabled:opacity-30`}>
              Undo
            </button>
            <button type="button" onClick={() => commit(session.hadCutout ? maskFromAlpha(img) : fullMask(img))} className={`${pill(false)} border border-white/10`}>
              Start again
            </button>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <label className="block text-[11px] text-white/60">
              <span className="flex justify-between">Colour tolerance <span className="font-mono text-white/80">{tolerance}</span></span>
              <input type="range" min={0} max={100} step={1} value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} className="mt-1 w-full accent-white" />
            </label>
            <label className="block text-[11px] text-white/60">
              <span className="flex justify-between">Brush size <span className="font-mono text-white/80">{brush} px</span></span>
              <input type="range" min={1} max={Math.max(8, Math.round(Math.max(img.width, img.height) / 10))} step={1} value={brush} onChange={(e) => setBrush(Number(e.target.value))} className="mt-1 w-full accent-white" />
            </label>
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
        <section className="flex w-[360px] shrink-0 flex-col gap-3" aria-label="What it makes">
          <div className="relative h-[300px] shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#2a2a2e]">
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
              <div className="mt-1.5 font-mono text-[10px] text-white/40">
                symmetry {s.symmetry.toFixed(2)} · lean {s.tiltDeg.toFixed(1)}° · solid {s.solidity.toFixed(2)} · holes {s.holes.toFixed(3)} · parts {s.parts} · shading {s.shading.toFixed(2)}
              </div>
            )}
          </div>

          <div>
            <div className="mb-1 text-[11px] text-white/60">Make it as</div>
            <div className="flex gap-1 rounded-xl bg-white/5 p-1">
              {(["revolve", "card", "relief"] as const).map((r) => (
                <button key={r} type="button" aria-pressed={rung === r} onClick={() => setRungChoice(r)} className={`${pill(rung === r)} flex-1`}>
                  {RUNG_INFO[r].label}
                  {r === s.suggestion ? " (suggested)" : ""}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] leading-snug text-white/45">{RUNG_INFO[rung].limits}</p>
          </div>
          {rung === "relief" && <ReliefPanel original={img} depth={depth} onDepth={(d) => setDepth(d)} strength={reliefDepth} onStrength={setReliefDepth} triangles={triangles} />}

          <div>
            <div className="mb-1 text-[11px] text-white/60">Made of (your choice; it is not guessed from the picture)</div>
            <div className="flex flex-wrap gap-1">
              {PICTURE_MATERIALS.map((m) => (
                <button key={m} type="button" aria-pressed={look.material === m} onClick={() => setMaterial(m)} className={`${pill(look.material === m)} border border-white/10`}>
                  {MATERIAL_LABEL[m]}
                </button>
              ))}
            </div>
          </div>

          <label className="block text-[11px] text-white/60">
            <span className="flex items-center justify-between">
              Real height
              <span className="flex items-center gap-1">
                <input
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
                  className="w-16 rounded border border-white/15 bg-black/40 px-1 py-0.5 text-right font-mono text-white"
                />
                cm
              </span>
            </span>
            <input type="range" min={PRODUCT_LIMITS.picture.heightCm[0]} max={maxH} step={0.1} value={look.heightCm} onChange={(e) => setHeight(Number(e.target.value))} className="mt-1 w-full accent-white" />
            <span className="text-white/40">{(look.heightCm * aspect).toFixed(1)} cm wide. Up to {maxH.toFixed(1)} cm tall fits the turntable.</span>
          </label>

          {rung !== "revolve" && (
            <label className="block text-[11px] text-white/60">
              <span className="flex justify-between">{rung === "relief" ? "Slab behind the relief" : "Thickness"} <span className="font-mono text-white/80">{thickness.toFixed(1)} mm</span></span>
              <input type="range" min={PRODUCT_LIMITS.picture.thicknessMm[0]} max={20} step={0.1} value={thickness} onChange={(e) => setThickness(Number(e.target.value))} className="mt-1 w-full accent-white" />
            </label>
          )}
          {rung !== "relief" && (
            <label className="flex items-center justify-between text-[11px] text-white/70">
              Picture on the back too (mirrored)
              <input type="checkbox" checked={wrap} onChange={(e) => setWrap(e.target.checked)} className="accent-white" />
            </label>
          )}

          {error && <p role="alert" className="rounded-lg border border-red-300/30 bg-red-400/10 p-2 text-[11px] text-red-100">{error}</p>}
          <div className="mt-auto flex gap-2">
            <button type="button" onClick={onClose} className="rounded-full border border-white/20 px-4 py-2 text-sm text-white/80 hover:bg-white/10">
              Cancel
            </button>
            <button type="button" onClick={place} disabled={busy || !s.ok} className="flex-1 rounded-full bg-white px-4 py-2 text-sm font-medium text-black disabled:opacity-40">
              {busy ? "Placing…" : session.current ? "Update the product" : "Put it on the turntable"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
