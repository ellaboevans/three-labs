/**
 * Geometry and texture for picture products, in three.js (the numbers come from `meshes.ts`).
 * Shared by the turntable, the editor's preview and the export.
 */
import {
  BufferGeometry,
  CanvasTexture,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Path,
  Shape,
  SRGBColorSpace,
  Uint32BufferAttribute,
  Vector2,
  type ExtrudeGeometryOptions,
} from "three";
import type { PictureMaterial, PictureRung } from "../catalog";
import { cardOutline, revolveMesh, revolveProfile } from "./meshes";
import type { OpenPicture } from "./pictureModel";
import { bleed } from "./raster";
import { buildRelief, type ReliefMesh } from "../../relief/reliefMesh";

export interface PictureLook {
  rung: PictureRung;
  material: PictureMaterial;
  /** Real size, to work out the card's thickness relative to its height. */
  heightCm: number;
  thicknessMm: number;
  wrap: boolean;
  /** Relief only: 0 (a flat slab) to 1 (the deepest relief). */
  reliefDepth: number;
}

/** A card's thickness in object units (its height is 1). */
export const cardDepth = (look: Pick<PictureLook, "thicknessMm" | "heightCm">) => Math.max(0.002, look.thicknessMm / 10 / look.heightCm);

export const colourHex = (c: [number, number, number]) =>
  `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;

/** The picture as a texture, with its colours spread past the outline so edges have no fringe. */
/** The prepared picture, made once per open picture and shared by the preview, the turntable and the export. */
const prepared = new WeakMap<OpenPicture, HTMLCanvasElement>();
export function pictureTexture(p: OpenPicture): CanvasTexture {
  let c = prepared.get(p);
  if (!c) {
    const r = bleed(p.cutout, p.mask, 6);
    c = document.createElement("canvas");
    c.width = r.width;
    c.height = r.height;
    c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(r.data), r.width, r.height), 0, 0);
    prepared.set(p, c);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildRevolve(p: OpenPicture): BufferGeometry {
  const m = revolveMesh(revolveProfile(p.silhouette), p.silhouette);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(m.positions, 3));
  g.setAttribute("uv", new Float32BufferAttribute(m.uvs, 2));
  g.setIndex(new Uint32BufferAttribute(m.indices, 1));
  g.addGroup(0, m.frontCount, 0);
  g.addGroup(m.frontCount, m.backCount, 1);
  g.computeVertexNormals();
  // the profile's two ends sit on the axis, where every triangle is degenerate and the computed
  // normal is zero: point those straight down (base) or up (top)
  const n = g.getAttribute("normal"), pos = g.getAttribute("position");
  for (let i = 0; i < n.count; i++) {
    if (Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) < 1e-6) n.setXYZ(i, 0, pos.getY(i) < 0.5 ? -1 : 1, 0);
  }
  return g;
}

/** Card: the outline extruded to `depth` (object units), centred on z = 0. Groups: 0 front, 1 edges, 2 back. */
export function buildCard(p: OpenPicture, depth: number): BufferGeometry {
  const s = p.silhouette;
  const outline = cardOutline(p.mask, s);
  const shapes = outline.shapes.map(({ outer, holes }) => {
    const sh = new Shape(outer.map(([x, y]) => new Vector2(x, y)));
    sh.holes = holes.map((h) => new Path(h.map(([x, y]) => new Vector2(x, y))));
    return sh;
  });
  const b = s.cardBox;
  const H = b.y1 - b.y0 + 1;
  const cx = (b.x0 + b.x1 + 1) / 2;
  // caps map straight back into the picture; the edges do not use the picture
  const uv = (x: number, y: number) => new Vector2((x * H + cx) / s.width, 1 - (b.y1 + 1 - y * H) / s.height);
  const opts: ExtrudeGeometryOptions = {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
    UVGenerator: {
      generateTopUV: (_g, v, a, b, c) => [uv(v[a * 3], v[a * 3 + 1]), uv(v[b * 3], v[b * 3 + 1]), uv(v[c * 3], v[c * 3 + 1])],
      generateSideWallUV: () => [new Vector2(), new Vector2(), new Vector2(), new Vector2()],
    },
  };
  const g = new ExtrudeGeometry(shapes.length ? shapes : [new Shape([new Vector2(-0.3, 0), new Vector2(0.3, 0), new Vector2(0.3, 1), new Vector2(-0.3, 1)])], opts);
  // three puts both lids in group 0, the back (z = 0) first and then the front (z = depth): split them
  const lids = g.groups.find((gr) => gr.materialIndex === 0);
  const walls = g.groups.find((gr) => gr.materialIndex === 1);
  g.clearGroups();
  if (lids) {
    const half = lids.count / 2;
    const pos = g.getAttribute("position");
    const firstIsBack = Math.abs(pos.getZ(lids.start)) < depth / 2;
    g.addGroup(lids.start, half, firstIsBack ? 2 : 0);
    g.addGroup(lids.start + half, half, firstIsBack ? 0 : 2);
  }
  if (walls) g.addGroup(walls.start, walls.count, 1);
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}


/**
 * Relief: the picture pushed out by its depth map (Phase 8a), in object units (height 1, base at
 * y = 0, centred on z = 0). Groups: 0 the front (the picture), 1 the sides and the flat back (the
 * edge colour): two draw calls. Null when the picture has no depth map (a shared link, or not estimated).
 * The mesh's own numbers (cell size, triangle count) are in `userData.relief`.
 */
export function buildReliefGeometry(p: OpenPicture, look: Pick<PictureLook, "thicknessMm" | "heightCm" | "reliefDepth">): BufferGeometry | null {
  if (!p.depth || !p.silhouette.ok) return null;
  const m: ReliefMesh = buildRelief({
    mask: p.mask,
    width: p.silhouette.width,
    height: p.silhouette.height,
    box: p.silhouette.cardBox,
    depth: p.depth,
    strength: look.reliefDepth,
    baseThickness: cardDepth(look),
  });
  if (m.triangles === 0) return null;
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(m.positions, 3));
  g.setAttribute("uv", new Float32BufferAttribute(m.uvs, 2));
  g.setIndex(new Uint32BufferAttribute(m.indices, 1));
  // two groups, so two draw calls: the front (the picture) and the sides with the flat back (the edge colour)
  g.addGroup(0, m.frontCount, 0);
  g.addGroup(m.frontCount, m.sideCount + m.backCount, 1);
  g.computeVertexNormals();
  g.userData.relief = { triangles: m.triangles, step: m.step, thickness: m.thickness };
  return g;
}

/** The geometry of any picture product: Relief falls back to a thin Card when it has no depth map. */
export function buildPictureGeometry(p: OpenPicture, look: PictureLook): BufferGeometry {
  if (look.rung === "revolve") return buildRevolve(p);
  if (look.rung === "relief") return buildReliefGeometry(p, look) ?? buildCard(p, cardDepth(look));
  return buildCard(p, cardDepth(look));
}
