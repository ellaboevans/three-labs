"use client";

/**
 * The framed photographs on the front wall (PRD-006, ADR-013): for each work in `works.ts`, a
 * picture behind a paper mat in a dark wooden frame, with an engraved brass plate under it naming
 * the photographer (or, for the last frame, the studio's maker), the picture and its year.
 *
 * Cost, for the whole gallery: one mesh for all the mouldings, one for all the mats, one for all
 * the plates (one small canvas texture between them) and one per picture. No glass, no
 * transmission, no light of its own and no per-frame work. Nothing here moves.
 *
 * Light: every part reads the front wall's baked light at the place it hangs over (its `uv1` is
 * the wall's, see `layout.ts`), so the frames are lit exactly as the brick behind them in either
 * mood and take the set lights like any wall. The materials carry `borrowsLight`, which tells the
 * room bake to leave them out: they are not surfaces of the lightmap and cast no baked shadow, so
 * the bake is the same with or without the gallery (RULES 25a does not apply to it).
 *
 * The pictures are fetched after the room is on screen; until one arrives its place shows the
 * mat's paper. Clicking a picture (Studio view) asks for its card; the same works are listed in
 * the Walk card for the keyboard.
 */
import { useEffect, useMemo, useState } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { BoxGeometry, BufferGeometry, CanvasTexture, Float32BufferAttribute, PlaneGeometry, SRGBColorSpace, TextureLoader, type Texture } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { chartUv } from "../bake/atlas";
import { StaticBatch } from "../batch";
import { useBaked } from "../roomLight";
import { FACE_D, GALLERY_GROUP, hang, lightUv, MAT, MOULD, PLAQUE, TITLE_PLATE, type FramePlace } from "./layout";
import { GALLERY, GALLERY_NAME, galleryUrl, plaqueLines, type GalleryWork } from "./works";

/** Read by the room bake (`BakeProbe`): a material with this is lit by the wall behind it, not baked. */
const BORROWS = { borrowsLight: true };

const PAPER = "#ece7dc";
const WOOD = "#3a2a1d";
/** One row of the plates' shared texture: the title plate first, then one per work. */
const PLATE_TEX = { w: 768, rowH: 192 } as const; // 4:1, the plate's own proportion

/** Give a part its light: the front wall's lightmap coordinate under each of its points. Positions are wall coordinates. */
function lit<T extends BufferGeometry>(geo: T): T {
  const pos = geo.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const [a, b] = lightUv(pos.getX(i), pos.getY(i));
    uv[i * 2] = a;
    uv[i * 2 + 1] = b;
  }
  geo.setAttribute("uv1", new Float32BufferAttribute(chartUv("wallFront", uv), 2));
  return geo;
}

/**
 * A bar of moulding. Borrowed light has no direction (the lightmap holds the wall's light, the same
 * for every face), so a bar would be one flat colour and lose its shape. Each face is given a fixed
 * shade by which way it looks instead: the front lightest, the top a little darker, the sides
 * darker, the underside darkest. The same in both moods; no light is computed.
 */
function box(w: number, h: number, d: number, u: number, y: number, z: number) {
  const g = new BoxGeometry(w, h, d).translate(u, y, z);
  const n = g.getAttribute("normal");
  const shade = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const v = n.getZ(i) > 0.5 ? 1 : n.getY(i) > 0.5 ? 0.8 : n.getY(i) < -0.5 ? 0.38 : 0.58;
    shade[i * 3] = shade[i * 3 + 1] = shade[i * 3 + 2] = v;
  }
  g.setAttribute("color", new Float32BufferAttribute(shade, 3));
  return g;
}
const plane = (w: number, h: number, u: number, y: number, z: number) => new PlaneGeometry(w, h).translate(u, y, z);

/** Point a plate's uv at row `row` of `rows` in the shared texture (row 0 is at the top). */
function toRow(plate: BufferGeometry, row: number, rows: number) {
  const uv = plate.getAttribute("uv");
  for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (row + 1 - uv.getY(k)) / rows);
  return plate;
}

function buildGallery({ title, frames: places }: { title: { u: number; y: number } | null; frames: FramePlace[] }) {
  const rows = places.length + 1;
  const wood: BufferGeometry[] = [];
  const mat: BufferGeometry[] = [];
  const plates: BufferGeometry[] = [];
  const pictures: { id: string; geo: BufferGeometry }[] = [];
  // the gallery's name, at the left end of the line
  if (title) plates.push(toRow(plane(TITLE_PLATE.w, TITLE_PLATE.h, title.u, title.y, TITLE_PLATE.d), 0, rows));
  places.forEach((p, i) => {
    const { w: W, h: H } = p.outer;
    const f = MOULD.face, D = MOULD.depth;
    // the moulding: top and bottom rails across the full width, the stiles between them
    wood.push(
      box(W, f, D, p.u, p.y + H / 2 - f / 2, D / 2),
      box(W, f, D, p.u, p.y - H / 2 + f / 2, D / 2),
      box(f, H - 2 * f, D, p.u - W / 2 + f / 2, p.y, D / 2),
      box(f, H - 2 * f, D, p.u + W / 2 - f / 2, p.y, D / 2),
    );
    // the mat: four strips of paper around the picture, in the picture's plane
    const iw = W - 2 * f, ih = H - 2 * f;
    mat.push(
      plane(iw, MAT, p.u, p.y + ih / 2 - MAT / 2, FACE_D),
      plane(iw, MAT, p.u, p.y - ih / 2 + MAT / 2, FACE_D),
      plane(MAT, ih - 2 * MAT, p.u - iw / 2 + MAT / 2, p.y, FACE_D),
      plane(MAT, ih - 2 * MAT, p.u + iw / 2 - MAT / 2, p.y, FACE_D),
    );
    pictures.push({ id: p.id, geo: lit(plane(p.pic.w, p.pic.h, p.u, p.y, FACE_D)) });
    // the work's plaque: row i + 1 of the shared texture
    plates.push(toRow(plane(PLAQUE.w, PLAQUE.h, p.plaque.u, p.plaque.y, PLAQUE.d), i + 1, rows));
  });
  const merged = (parts: BufferGeometry[]) => {
    if (!parts.length) return new BufferGeometry(); // an emptied gallery draws nothing
    const g = lit(mergeGeometries(parts)!);
    parts.forEach((q) => q.dispose());
    return g;
  };
  return { wood: merged(wood), mat: merged(mat), plates: merged(plates), pictures };
}

/** Shrink a line's type until it fits the plate. */
function fitText(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, maxW: number) {
  let size = px;
  g.font = font(size);
  while (size > 8 && g.measureText(text).width > maxW) {
    size -= 1;
    g.font = font(size);
  }
}

/**
 * All the plates in one texture: satin brass, engraved dark, a soft bevel and two screws. The first
 * row is the title plate (the gallery's name over its line, larger); then one row per work, the
 * photographer's name over the picture's title and year. Drawn with the browser's own serif face
 * (no font file is loaded), so the letterforms differ a little between systems.
 */
function plateTexture(works: GalleryWork[]) {
  const { w, rowH } = PLATE_TEX;
  const rows: { lines: [string, string]; title: boolean }[] = [
    { lines: [GALLERY_NAME.name.toUpperCase(), GALLERY_NAME.line], title: true },
    ...works.map((work) => ({ lines: plaqueLines(work), title: false })),
  ];
  const c = document.createElement("canvas");
  c.width = w;
  c.height = rowH * rows.length;
  const g = c.getContext("2d")!;
  rows.forEach((row, i) => {
    const y0 = i * rowH;
    const brass = g.createLinearGradient(0, y0, 0, y0 + rowH);
    brass.addColorStop(0, "#c9a965");
    brass.addColorStop(0.5, "#b8965a");
    brass.addColorStop(1, "#a5834a");
    g.fillStyle = brass;
    g.fillRect(0, y0, w, rowH);
    // brushed: fine horizontal strokes, the same on every system
    for (let k = 0; k < rowH; k += 2) {
      g.fillStyle = k % 4 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.04)";
      g.fillRect(0, y0 + k, w, 1);
    }
    // bevel: light along the top and left, shade along the bottom and right
    g.fillStyle = "rgba(255,244,214,0.55)";
    g.fillRect(0, y0, w, 3);
    g.fillRect(0, y0, 3, rowH);
    g.fillStyle = "rgba(40,26,8,0.55)";
    g.fillRect(0, y0 + rowH - 3, w, 3);
    g.fillRect(w - 3, y0, 3, rowH);
    for (const x of [30, w - 30]) {
      g.fillStyle = "#6f5a33";
      g.beginPath();
      g.arc(x, y0 + rowH / 2, 9, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(20,12,2,0.8)";
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(x - 6, y0 + rowH / 2 - 3);
      g.lineTo(x + 6, y0 + rowH / 2 + 3);
      g.stroke();
    }
    const [name, caption] = row.lines;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#231a0c";
    const maxW = w - 130;
    // capitals spaced as engravers set them: a hair space on a plaque, a thin space on the title
    const spaced = name.split("").join(row.title ? "\u2009" : "\u200a");
    fitText(g, spaced, (px) => `600 ${px}px Georgia, "Times New Roman", serif`, row.title ? 70 : 56, maxW);
    g.fillText(spaced, w / 2, y0 + rowH * (row.title ? 0.4 : 0.37));
    fitText(g, caption, (px) => `italic ${px}px Georgia, "Times New Roman", serif`, row.title ? 36 : 40, maxW);
    g.fillText(caption, w / 2, y0 + rowH * (row.title ? 0.74 : 0.7));
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function Gallery({ onOpen }: { onOpen?: (id: string) => void }) {
  const baked = useBaked();
  const invalidate = useThree((s) => s.invalidate);
  const built = useMemo(() => ({ ...buildGallery(hang()), plateMap: GALLERY.length ? plateTexture(GALLERY) : null }), []);
  useEffect(
    () => () => {
      built.wood.dispose();
      built.mat.dispose();
      built.plates.dispose();
      built.pictures.forEach((p) => p.geo.dispose());
      built.plateMap?.dispose();
    },
    [built],
  );

  // The pictures arrive after the room is drawn. The canvas renders on demand, so each asks for a frame.
  const [maps, setMaps] = useState<Record<string, Texture>>({});
  useEffect(() => {
    let live = true;
    const made: Texture[] = [];
    const loader = new TextureLoader();
    for (const w of GALLERY) {
      loader.load(galleryUrl(w), (t) => {
        if (!live) {
          t.dispose();
          return;
        }
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = 8;
        made.push(t);
        setMaps((m) => ({ ...m, [w.id]: t }));
        invalidate();
      });
    }
    return () => {
      live = false;
      made.forEach((t) => t.dispose());
    };
  }, [invalidate]);

  // never leave the hand cursor behind
  useEffect(
    () => () => {
      document.body.style.cursor = "";
    },
    [],
  );

  if (!GALLERY.length) return null;
  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = "pointer";
  };
  const out = () => {
    document.body.style.cursor = "";
  };
  return (
    <StaticBatch name="gallery">
      <group name="gallery" position={GALLERY_GROUP.position} rotation={[0, GALLERY_GROUP.yaw, 0]}>
        <mesh geometry={built.wood} castShadow={false} receiveShadow={false}>
          <meshStandardMaterial color={WOOD} vertexColors roughness={0.5} metalness={0} userData={BORROWS} {...baked} />
        </mesh>
        <mesh geometry={built.mat} castShadow={false} receiveShadow={false}>
          <meshStandardMaterial color={PAPER} roughness={0.95} metalness={0} userData={BORROWS} {...baked} />
        </mesh>
        <mesh geometry={built.plates} castShadow={false} receiveShadow={false}>
          <meshStandardMaterial map={built.plateMap} roughness={0.42} metalness={0.3} userData={BORROWS} {...baked} />
        </mesh>
        {built.pictures.map((p) => {
          const map = maps[p.id];
          return (
            // the picture changes after mount (its file arrives), so it stays out of the batch (RULES 23b)
            <mesh
              key={p.id}
              name={`gallery:${p.id}`}
              geometry={p.geo}
              castShadow={false}
              receiveShadow={false}
              userData={{ noBatch: true }}
              onClick={onOpen ? (e) => { e.stopPropagation(); onOpen(p.id); } : undefined}
              onPointerOver={onOpen ? over : undefined}
              onPointerOut={onOpen ? out : undefined}
            >
              {/* a new material when the picture arrives: a material cannot gain a map in place */}
              <meshStandardMaterial key={map ? "picture" : "paper"} map={map ?? null} color={map ? "#ffffff" : PAPER} roughness={0.8} metalness={0} userData={BORROWS} {...baked} />
            </mesh>
          );
        })}
      </group>
    </StaticBatch>
  );
}
