/**
 * The ID pass (PRD-003: "A subject mask comes from rendering an ID pass, which is cheap and exact";
 * ADR-010). Run once per reviewed capture, never per frame (RULES 22, PRD-002).
 *
 * From the camera that took the picture, into a small off-screen target:
 * 1. the whole scene in black, with the product's see-through parts (its glass) hidden, to fill
 *    the depth buffer: anything in front of the product hides it, as in the picture;
 * 2. the label meshes (the bottle's label, the watch's dial and hands) in white, depth-tested
 *    against that, front faces only: the label region, which a label turned away from the camera
 *    leaves empty, and which a watch's crystal does not hide;
 * 3. the whole product in white, glass included: the product mask.
 *
 * Plain `MeshBasicMaterial`, no shader code (RULES 26). Every renderer and scene setting touched
 * is put back, and the target and materials are freed, before it returns.
 *
 * Meshes say what they are with `userData`: `region: "label"` and `seeThrough: true`. The product
 * is everything under the object named "turntable" (subject.tsx).
 */
import { DoubleSide, FrontSide, MeshBasicMaterial, WebGLRenderTarget, type Camera, type Color, type Mesh, type Object3D, type Scene, type Texture, type WebGLRenderer } from "three";

export interface MaskRequest {
  /** The drawing buffer's size, pixels. */
  canvasW: number;
  canvasH: number;
  /** The captured part of it (the viewfinder), drawing-buffer pixels from the top left. */
  crop: { x: number; y: number; w: number; h: number };
  /** The size of the analysis copy the masks must match. */
  outW: number;
  outH: number;
}

export interface Masks {
  subject: Uint8Array;
  /** Null when the product has no label meshes at all. */
  label: Uint8Array | null;
}

const LABEL_LAYER = 30;
const SUBJECT_LAYER = 31;

function shown(o: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

export function renderMasks(gl: WebGLRenderer, scene: Scene, camera: Camera, req: MaskRequest): Masks {
  const s = req.outW / req.crop.w;
  const W = Math.max(1, Math.round(req.canvasW * s));
  const H = Math.max(1, Math.round(req.canvasH * s));
  const cx = Math.round(req.crop.x * s), cy = Math.round(req.crop.y * s);

  const product: Mesh[] = [], labels: Mesh[] = [], glass: Mesh[] = [];
  scene.getObjectByName("turntable")?.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || !shown(m)) return;
    product.push(m);
    if (m.userData.region === "label") labels.push(m);
    if (m.userData.seeThrough) glass.push(m);
  });

  const target = new WebGLRenderTarget(W, H, { depthBuffer: true });
  const black = new MeshBasicMaterial({ color: 0x000000, side: DoubleSide, toneMapped: false });
  const whiteBoth = new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide, toneMapped: false });
  const whiteFront = new MeshBasicMaterial({ color: 0xffffff, side: FrontSide, toneMapped: false });

  // what is put back afterwards
  const prev = {
    target: gl.getRenderTarget(),
    autoClear: gl.autoClear,
    shadows: gl.shadowMap.autoUpdate,
    clearAlpha: gl.getClearAlpha(),
    clearColor: gl.getClearColor((black.color as Color).clone()),
    background: scene.background as Color | Texture | null,
    override: scene.overrideMaterial,
    layers: camera.layers.mask,
  };
  const px = new Uint8Array(W * H * 4);
  const read = (): Uint8Array => {
    gl.readRenderTargetPixels(target, 0, 0, W, H, px);
    const out = new Uint8Array(req.outW * req.outH);
    for (let y = 0; y < req.outH; y++) {
      const ty = H - 1 - Math.min(H - 1, Math.max(0, cy + y)); // the target's rows run bottom up
      for (let x = 0; x < req.outW; x++) {
        const tx = Math.min(W - 1, Math.max(0, cx + x));
        out[y * req.outW + x] = px[(ty * W + tx) * 4] > 127 ? 1 : 0;
      }
    }
    return out;
  };

  let subject: Uint8Array;
  let label: Uint8Array | null = null;
  try {
    gl.shadowMap.autoUpdate = false; // the masks need no shadows; leave the shadow maps as they are
    gl.autoClear = false;
    scene.background = null;
    gl.setRenderTarget(target);
    gl.setClearColor(0x000000, 1);
    gl.clear(true, true, true);

    // 1. depth of everything, glass hidden
    for (const m of glass) m.visible = false;
    scene.overrideMaterial = black;
    gl.render(scene, camera);
    for (const m of glass) m.visible = true;

    // 2. the label region
    if (labels.length) {
      for (const m of labels) m.layers.enable(LABEL_LAYER);
      camera.layers.set(LABEL_LAYER);
      scene.overrideMaterial = whiteFront;
      gl.render(scene, camera);
      label = read();
      for (const m of labels) m.layers.disable(LABEL_LAYER);
      gl.clear(true, false, false); // colour only: keep the depth
    }

    // 3. the product
    for (const m of product) m.layers.enable(SUBJECT_LAYER);
    camera.layers.set(SUBJECT_LAYER);
    scene.overrideMaterial = whiteBoth;
    gl.render(scene, camera);
    subject = read();
    for (const m of product) m.layers.disable(SUBJECT_LAYER);
  } finally {
    for (const m of glass) m.visible = true;
    camera.layers.mask = prev.layers;
    scene.overrideMaterial = prev.override;
    scene.background = prev.background;
    gl.setRenderTarget(prev.target);
    gl.setClearColor(prev.clearColor, prev.clearAlpha);
    gl.autoClear = prev.autoClear;
    gl.shadowMap.autoUpdate = prev.shadows;
    target.dispose();
    black.dispose();
    whiteBoth.dispose();
    whiteFront.dispose();
  }
  return { subject: subject!, label };
}
