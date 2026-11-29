/**
 * Builds the scene the path tracer draws from a `RenderPlan` (plan.ts), and from nothing else
 * (PHASES "Phase 8b", ADR-011). It takes no live scene, so it has nothing to copy the room, a flag
 * or the photographer from: the Render is the set only, by construction.
 *
 * Part of the Render's own chunk: loaded only when Render is pressed.
 */
import {
  Box3,
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  EquirectangularReflectionMapping,
  FloatType,
  Group,
  LinearFilter,
  Mesh,
  RGBAFormat,
  Scene,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type PerspectiveCamera,
  type RectAreaLight,
} from "three";
import { CARDS, SET_PROPS } from "../layout";
import { TRACED_SET, type TracedDef } from "../materials";
import { TURNTABLE_RADIUS, TURNTABLE_TOP } from "../products/catalog";
import { makeEndCap, makeSweep } from "../cycGeometry";
import { CYC, ROOM } from "../shots";
import type { PlanLight, PlanObject, RenderPlan } from "./plan";
import { buildProduct, tracedMaterial, type Keep } from "./productParts";

/** The lens, as the tracer's camera understands it. */
export type TracedCamera = PerspectiveCamera & { focusDistance: number; bokehSize: number; apertureBlades: number };
/** The tracer's own camera and area-light classes, handed in so this file needs no tracer code. */
export interface TracerParts {
  camera: () => TracedCamera;
  areaLight: (circular: boolean) => RectAreaLight;
}

/** What was built, in numbers: for the document-to-render check and for the dialog. */
export interface SetReport {
  objects: { role: PlanObject["role"]; name: string; meshes: number; triangles: number; min: [number, number, number]; max: [number, number, number] }[];
  lights: { id: string; circular: boolean; width: number; height: number; position: [number, number, number]; facing: [number, number, number]; intensity: number; color: [number, number, number] }[];
  camera: { position: [number, number, number]; facing: [number, number, number]; fovDeg: number; aspect: number; focusDistance: number; apertureMm: number };
  meshes: number;
  triangles: number;
  background: string;
  fillIntensity: number;
}

export interface TracedSet {
  scene: Scene;
  camera: TracedCamera;
  report: SetReport;
  dispose: () => void;
}

/** The mood's fill light as an equirect picture: three soft panels on black, placed as the live view's are. */
function fillTexture(fill: RenderPlan["fill"]): DataTexture {
  const W = 256, H = 128;
  const data = new Float32Array(W * H * 4);
  for (let j = 0; j < H; j++) {
    const lat = ((j + 0.5) / H - 0.5) * Math.PI; // row 0 is straight down
    for (let i = 0; i < W; i++) {
      const lon = ((i + 0.5) / W - 0.5) * 2 * Math.PI; // three's equirect: u = atan2(z, x) / 2π + 0.5
      const dx = Math.cos(lat) * Math.cos(lon), dy = Math.sin(lat), dz = Math.cos(lat) * Math.sin(lon);
      let v = 0;
      // overhead panel: 10 × 10 m at y = 6
      if (dy > 1e-6) {
        const t = 6 / dy;
        if (Math.abs(dx * t) <= 5 && Math.abs(dz * t) <= 5) v = fill.top;
      }
      // side panels: 8 × 4 m, centred at (∓7, 2, 2), facing the set
      if (v === 0 && Math.abs(dx) > 1e-6) {
        const t = 7 / Math.abs(dx);
        const y = dy * t, z = dz * t;
        if (y >= 0 && y <= 4 && z >= -2 && z <= 6) v = dx < 0 ? fill.windowSide : fill.farSide;
      }
      const k = (j * W + i) * 4;
      data[k] = data[k + 1] = data[k + 2] = v;
      data[k + 3] = 1;
    }
  }
  const t = new DataTexture(data, W, H, RGBAFormat, FloatType);
  t.mapping = EquirectangularReflectionMapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

const tri = (g: BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const v3 = (v: Vector3): [number, number, number] => [v.x, v.y, v.z];

export function buildTracedSet(plan: RenderPlan, parts: TracerParts): TracedSet {
  const scene = new Scene();
  const made: { dispose: () => void }[] = [];
  const keep: Keep = (x) => {
    made.push(x);
    return x;
  };
  const surface = (def: TracedDef, color?: string) => tracedMaterial(def, keep, { color });
  const report: SetReport["objects"] = [];

  try {
    /* ---------- the things on the set, one builder per role ---------- */
    for (const o of plan.objects) {
      const g = new Group();
      switch (o.role) {
        case "product": {
          g.name = `product:${o.subject.id}`;
          g.position.set(0, TURNTABLE_TOP, 0);
          g.add(buildProduct(o.subject, keep));
          break;
        }
        case "turntable": {
          g.name = "turntable";
          const R = TURNTABLE_RADIUS;
          const acrylic = surface(TRACED_SET.turntable);
          const side = new Mesh(keep(new CylinderGeometry(R, R, TURNTABLE_TOP, 96)), acrylic);
          side.position.set(0, TURNTABLE_TOP / 2, 0);
          const top = new Mesh(keep(new CircleGeometry(R, 96)), acrylic);
          top.position.set(0, TURNTABLE_TOP + 0.0005, 0);
          top.rotation.set(-Math.PI / 2, 0, 0);
          g.add(side, top);
          break;
        }
        case "backdrop": {
          // the cyc: the sweep, its two end caps and the trim down each edge, as `Backdrop` draws them
          g.name = "backdrop";
          const paint = surface(TRACED_SET.backdrop, o.color);
          g.add(new Mesh(keep(makeSweep()), paint));
          const cap = keep(makeEndCap());
          const trim = keep(new BoxGeometry(0.12, ROOM.h, 0.1));
          const trimPaint = surface(TRACED_SET.cycTrim);
          for (const s of [-1, 1]) {
            const c = new Mesh(cap, paint);
            c.position.set(s * CYC.halfW, 0, 0);
            c.rotation.set(0, Math.PI / 2, 0);
            const t = new Mesh(trim, trimPaint);
            t.position.set(s * (CYC.halfW + 0.05), ROOM.h / 2, -2.95);
            g.add(c, t);
          }
          break;
        }
        case "prop": {
          g.name = `prop:${o.which}`;
          const P = SET_PROPS;
          if (o.which === "ball") {
            const m = new Mesh(keep(new SphereGeometry(P.ball.r, 64, 64)), surface(TRACED_SET.ball));
            m.position.set(...P.ball.p);
            g.add(m);
          } else if (o.which === "cube") {
            const m = new Mesh(keep(new BoxGeometry(P.cube.size, P.cube.size, P.cube.size)), surface(TRACED_SET.cube));
            m.position.set(...P.cube.p);
            m.rotation.set(0, P.cube.yaw, 0);
            g.add(m);
          } else {
            const m = new Mesh(keep(new CylinderGeometry(P.drum.r, P.drum.r, P.drum.h, 64)), surface(TRACED_SET.drum));
            m.position.set(...P.drum.p);
            g.add(m);
          }
          break;
        }
        case "card": {
          // a black card on its stand, as `Flags` draws it (the live Camera view hides them; a Render shows what is on the set)
          g.name = `card:${o.side < 0 ? "left" : "right"}`;
          g.position.set(o.side * CARDS.x, 0, CARDS.z);
          g.rotation.set(0, o.side * -CARDS.yaw, 0);
          const board = new Mesh(keep(new BoxGeometry(CARDS.w, CARDS.h, 0.03)), surface(TRACED_SET.card));
          board.position.set(0, CARDS.y, 0);
          const rod = new Mesh(keep(new CylinderGeometry(0.02, 0.02, 0.5, 10)), surface(TRACED_SET.cardStand));
          rod.position.set(0, 0.25, -0.06);
          const base = new Mesh(keep(new CylinderGeometry(CARDS.base, CARDS.base, 0.03, 24)), surface(TRACED_SET.cardBase));
          base.position.set(0, 0.015, -0.06);
          g.add(board, rod, base);
          break;
        }
      }
      g.userData.role = o.role;
      scene.add(g);
      g.updateMatrixWorld(true);
      let meshes = 0, triangles = 0;
      g.traverse((c) => {
        const m = c as Mesh;
        if (m.isMesh) {
          meshes++;
          triangles += tri(m.geometry);
        }
      });
      const box = new Box3().setFromObject(g);
      report.push({ role: o.role, name: g.name, meshes, triangles: Math.round(triangles), min: v3(box.min), max: v3(box.max) });
    }

    /* ---------- the softboxes: real area lights, one sided, facing the subject ---------- */
    const lights: SetReport["lights"] = [];
    const facing = new Vector3();
    const place = (l: PlanLight) => {
      const light = parts.areaLight(l.circular);
      light.color = new Color(l.color[0], l.color[1], l.color[2]);
      light.intensity = l.intensity;
      light.width = l.width;
      light.height = l.height;
      light.position.set(...l.position);
      light.lookAt(...l.target);
      light.name = `softbox:${l.id}`;
      light.userData.role = "softbox";
      scene.add(light);
      light.updateMatrixWorld(true);
      // a rect area light emits along its local -z
      facing.set(0, 0, -1).transformDirection(light.matrixWorld);
      lights.push({ id: l.id, circular: l.circular, width: light.width, height: light.height, position: v3(light.position), facing: v3(facing), intensity: light.intensity, color: [light.color.r, light.color.g, light.color.b] });
    };
    plan.lights.forEach(place);

    /* ---------- the mood's fill, and what is behind everything ---------- */
    scene.environment = keep(fillTexture(plan.fill));
    scene.environmentIntensity = plan.fill.intensity;
    scene.background = new Color(plan.background);

    /* ---------- the camera: the shot's pose and lens ---------- */
    const c = plan.camera;
    const camera = parts.camera();
    camera.fov = c.fovDeg;
    camera.aspect = c.aspect;
    camera.near = 0.1;
    camera.far = 80;
    camera.position.set(...c.position);
    camera.lookAt(...c.target);
    camera.updateProjectionMatrix();
    camera.focusDistance = c.focusDistance;
    camera.bokehSize = c.apertureMm;
    camera.updateMatrixWorld(true);
    const dir = new Vector3();
    camera.getWorldDirection(dir);

    return {
      scene,
      camera,
      report: {
        objects: report,
        lights,
        camera: { position: v3(camera.position), facing: v3(dir), fovDeg: camera.fov, aspect: camera.aspect, focusDistance: camera.focusDistance, apertureMm: camera.bokehSize },
        meshes: report.reduce((s, o) => s + o.meshes, 0),
        triangles: report.reduce((s, o) => s + o.triangles, 0),
        background: plan.background,
        fillIntensity: plan.fill.intensity,
      },
      dispose: () => {
        for (const d of made) d.dispose();
      },
    };
  } catch (e) {
    for (const d of made) d.dispose();
    throw e;
  }
}
