/**
 * The tether workstation and the studio's cables (PHASES "Phase 9", ADR-012): every cable has two
 * real ends and nothing in between passes through a solid, in every lighting setup and every shot;
 * the apple boxes are the real sizes; the exit sign meets its stated legibility numbers.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { defaultDoc, LIGHT_IDS, reduce } from "../doc";
import { EQUIPMENT, EQUIPMENT_DISCLAIMER, MARKS } from "./brands";
import { DISTRO } from "../layout";
import { DEFAULT_LIGHTS, PRESETS, type LightCfg, type LightId } from "../lights";
import { poseToPos, SHOTS } from "../shots";
import {
  checkCable, fixedCables, fixedEnds, headClearance, legClearance, lightCable, lightEnds, roomSolids, tetherCable, TETHER_MAX_M, tripodClearance,
} from "./cables";
import { APPLE, APPLE_BOXES, CHAIR, CHAIR_AT, deskSolids, DESK, FLOOR_BOX, inDesk, INCH, LAPTOP, LAPTOP_AT, LAPTOP_PORTS, MONITOR, MONITOR_AT, MONITOR_PORTS, toWorld } from "./layout";
import { EXIT_SIGN, exitLuminanceRatio } from "./exitSign";
import { CAMERA, CAMERA_PORT_AT, LENS_REACH } from "../camera/spec";

const setups = (): [string, Record<LightId, LightCfg>][] => {
  const asCfg = (d: ReturnType<typeof defaultDoc>) =>
    Object.fromEntries(LIGHT_IDS.map((id) => [id, { ...DEFAULT_LIGHTS[id], ...d.lights[id] }])) as Record<LightId, LightCfg>;
  return [["default", asCfg(defaultDoc())], ...Object.keys(PRESETS).map((k) => [k, asCfg(reduce(defaultDoc(), { type: "applyPreset", key: k }))] as [string, Record<LightId, LightCfg>])];
};

describe("the desk", () => {
  it("is a real desk: 75 cm high, 1.8 m by 75 cm, with room to sit at it", () => {
    assert.equal(DESK.top, 0.75);
    assert.ok(DESK.len >= 1.6 && DESK.len <= 2.0 && DESK.depth >= 0.7 && DESK.depth <= 0.8);
    // the chair's seat is at a seated height and tucks to the desk's front edge
    assert.ok(CHAIR.seatY >= 0.42 && CHAIR.seatY <= 0.52);
    const seatFront = inDesk(CHAIR_AT, [0, 0, -CHAIR.seatD / 2]);
    assert.ok(seatFront[2] < DESK.depth / 2 + 0.3 && seatFront[2] > DESK.depth / 2 - 0.1, `seat front at z ${seatFront[2].toFixed(2)}`);
  });

  it("has a 27-inch monitor and a 14-inch laptop in real sizes", () => {
    const diag = Math.hypot(MONITOR.screenW, MONITOR.screenH) / INCH;
    assert.ok(Math.abs(diag - 27) < 0.3, `monitor diagonal ${diag.toFixed(1)} in`);
    assert.ok(Math.abs(LAPTOP.w - 0.3126) < 0.001 && Math.abs(LAPTOP.d - 0.2212) < 0.001 && Math.abs(LAPTOP.h - 0.0155) < 0.001);
  });

  it("keeps the monitor's ports under its rear housing and the laptop's on its left side", () => {
    assert.ok(MONITOR_PORTS.usbc[0] < MONITOR_PORTS.mains[0]);
    for (const k of ["magsafe", "tb1", "tb2", "audio"] as const) assert.equal(LAPTOP_PORTS[k][0], -LAPTOP.w / 2, k);
    // left side faces away from the monitor, which stands to the laptop's right
    assert.ok(MONITOR_AT.at[0] > LAPTOP_AT.at[0]);
  });

  it("puts nothing inside anything else", () => {
    const s = deskSolids().filter((x) => !x.id.startsWith("basket") && x.id !== "strip" && x.id !== "chair:back" && x.id !== "chair:seat" && x.id !== "chair:base");
    for (let i = 0; i < s.length; i++) {
      for (let j = i + 1; j < s.length; j++) {
        const a = s[i], b = s[j];
        const overlap = [0, 1, 2].every((k) => a.min[k] < b.max[k] - 1e-6 && b.min[k] < a.max[k] - 1e-6);
        // the monitor's parts and the desk's own frame share contact faces, not volume
        if (overlap) assert.ok(a.id.split(":")[0] === b.id.split(":")[0], `${a.id} overlaps ${b.id}`);
      }
    }
  });
});

describe("apple boxes", () => {
  it("are the standard sizes: 20 × 12 in, and 8, 4 and 2 in tall", () => {
    assert.deepEqual(APPLE.full.map((m) => Math.round(m / INCH)), [20, 8, 12]);
    assert.deepEqual(APPLE.half.map((m) => Math.round(m / INCH)), [20, 4, 12]);
    assert.deepEqual(APPLE.quarter.map((m) => Math.round(m / INCH)), [20, 2, 12]);
  });
  it("rest on the floor or on each other, never in the air or in each other", () => {
    const [full, half] = APPLE_BOXES;
    assert.ok(Math.abs(full.place.at[1] - APPLE.full[1] / 2) < 1e-9);
    assert.ok(Math.abs(half.place.at[1] - (APPLE.full[1] + APPLE.half[1] / 2)) < 1e-9, "the half box sits on the full one");
    // its centre is over the full box's top, so it does not hang off the edge
    assert.ok(Math.abs(half.place.at[0] - full.place.at[0]) < 0.05 && Math.abs(half.place.at[2] - full.place.at[2]) < 0.05);
  });
});

describe("every cable has two real ends and goes through nothing", () => {
  const solids = roomSolids();

  it("the desk's cables", () => {
    const ends = fixedEnds();
    const cables = fixedCables();
    assert.deepEqual(cables.map((c) => c.id).sort(), ["feeder-L", "feeder-R", "monitor-mains", "monitor-usbc", "strip-cord"]);
    for (const c of cables) {
      const v = checkCable(c, solids, ends[c.id]);
      assert.deepEqual(v.slice(0, 3), [], `${c.id}: ${v[0]?.what} at ${v[0]?.at.map((n) => n.toFixed(3))}`);
    }
  });

  it("each light's mains, in every lighting setup", () => {
    for (const [name, lights] of setups()) {
      const sides = { L: 0, R: 0 };
      for (const id of LIGHT_IDS) {
        const cfg = lights[id];
        const side = cfg.pos[0] < 0 ? "L" : "R";
        const slot = sides[side]++;
        const c = lightCable(cfg, slot);
        const v = checkCable(c, solids, lightEnds(cfg, slot));
        assert.deepEqual(v.slice(0, 2), [], `${name}/${id}: ${v[0]?.what} at ${v[0]?.at.map((n) => n.toFixed(3))}`);
        assert.ok(legClearance(c, cfg) > -0.002, `${name}/${id}: touches a stand leg (${legClearance(c, cfg).toFixed(3)})`);
        assert.ok(headClearance(c, cfg) > -0.002, `${name}/${id}: runs through the monolight (${headClearance(c, cfg).toFixed(3)})`);
        // it ends at the box on its own side of the room
        const end = c.pts[c.pts.length - 1];
        assert.ok(Math.abs(end[0] - DISTRO[side][0]) < 0.15, `${name}/${id}: ends at the wrong box`);
      }
    }
  });

  it("the tether, in every shot and for every camera", () => {
    for (const shot of SHOTS) {
      const pos = poseToPos(shot.pose);
      const pitch = -Math.atan2(pos[1] - shot.pose.ty, Math.max(0.01, shot.pose.dist));
      const az = (shot.pose.az * Math.PI) / 180;
      const { cable } = tetherCable(pos, pitch, az);
      const ends: [[number, number, number], [number, number, number]] = [cable.pts[0], cable.pts[cable.pts.length - 1]];
      // the first end is the laptop's second Thunderbolt port
      const tb2 = toWorld(inDesk(LAPTOP_AT, LAPTOP_PORTS.tb2));
      assert.ok(Math.hypot(...(cable.pts[0].map((n, i) => n - tb2[i]) as [number, number, number])) < 0.0015, `${shot.key}: not at the laptop's port`);
      const v = checkCable(cable, solids, ends);
      assert.deepEqual(v.slice(0, 2), [], `${shot.key}: ${v[0]?.what} at ${v[0]?.at.map((n) => n.toFixed(3))}`);
      assert.ok(tripodClearance(cable, pos) > -0.003, `${shot.key}: touches a tripod leg (${tripodClearance(cable, pos).toFixed(3)})`);
      assert.ok(cable.length <= TETHER_MAX_M, `${shot.key}: ${cable.length.toFixed(2)} m is longer than ${TETHER_MAX_M} m`);
      assert.ok(cable.length > 1, `${shot.key}: too short to reach`);
    }
  });

  it("the floor outlet box stands where the strip's cord arrives", () => {
    const fb = toWorld(FLOOR_BOX.at);
    const cord = fixedCables().find((c) => c.id === "strip-cord")!;
    const end = cord.pts[cord.pts.length - 1];
    assert.ok(Math.hypot(end[0] - fb[0], end[2] - fb[2]) < 0.4);
  });
});

describe("the exit sign", () => {
  it("has letters at least 6 in (152 mm) tall and a stroke of at least 3/4 in (19 mm), as exit-sign codes ask", () => {
    assert.ok(EXIT_SIGN.letterH >= 6 * INCH - 1e-6, `letters ${EXIT_SIGN.letterH}`);
    assert.ok(EXIT_SIGN.stroke >= 0.75 * INCH - 1e-6, `stroke ${EXIT_SIGN.stroke}`);
    assert.ok(EXIT_SIGN.letterH < EXIT_SIGN.h, "letters fit on the sign");
  });
  it("is white on safety green with a luminance ratio between 5:1 and 15:1 (ISO 7010's range)", () => {
    const r = exitLuminanceRatio();
    assert.ok(r >= 5 && r <= 15, `ratio ${r.toFixed(1)}`);
  });
});


describe("the real equipment's brands", () => {
  it("are named in exactly one source file, so they can be taken down in one edit", () => {
    const named = /benq|macbook|magic keyboard|tetherpro|tether tools|matthews|photovue|\bcanon\b|eos r5|adobe|photoshop|lightroom/i;
    // "apple box" is a piece of film equipment, and "Apple M3" names the machine a measurement was made on: neither is the brand on the set
    const company = /\bApple\b(?! box| M\d|,)/;
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = path.join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|js|mjs|css|json)$/.test(f) && !/\.test\.ts$/.test(f)) {
          const text = readFileSync(p, "utf8");
          if (named.test(text) || company.test(text)) hits.push(p);
        }
      }
    };
    for (const d of ["src", "scripts", "public"]) {
      try {
        walk(path.join(process.cwd(), d));
      } catch {
        /* a folder that does not exist has no mentions */
      }
    }
    assert.deepEqual(hits.map((h) => path.relative(process.cwd(), h)), [path.join("src", "studio", "workstation", "brands.ts")]);
  });

  it("each is listed with what is modelled on it, and the note says they are unofficial", () => {
    assert.ok(EQUIPMENT.length >= 4);
    for (const e of EQUIPMENT) assert.ok(e.brand.length > 1 && e.what.length > 10, e.brand);
    assert.match(EQUIPMENT_DISCLAIMER, /unofficial/i);
    assert.match(EQUIPMENT_DISCLAIMER, /not .*(approved|endorsed)|endorsed/i);
    // the marks are switches in the same file
    assert.deepEqual(Object.keys(MARKS).sort(), ["boxes", "camera", "laptop", "monitor", "screens", "tether"]);
  });
});

describe("the camera", () => {
  it("is a full-frame mirrorless body and standard zoom in their published sizes", () => {
    assert.deepEqual([CAMERA.body.w, CAMERA.body.h, CAMERA.body.d].map((m) => Math.round(m * 10000) / 10), [138.5, 97.5, 88]);
    assert.equal(Math.round(CAMERA.lens.diam * 10000) / 10, 83.5);
    assert.equal(Math.round(CAMERA.lens.len * 10000) / 10, 107.3);
    assert.ok(CAMERA.mass > 0.7 && CAMERA.mass < 0.8);
  });
  it("has its tether port on the left face, low and toward the back, and the lens reaches forward of the body", () => {
    assert.ok(CAMERA_PORT_AT[0] < -CAMERA.body.w / 2 + 0.001 && CAMERA_PORT_AT[0] > -CAMERA.body.w / 2 - 0.003, "on the left face");
    assert.ok(CAMERA_PORT_AT[1] < 0 && CAMERA_PORT_AT[2] > 0, "low and toward the back");
    assert.ok(LENS_REACH > 0.15 && LENS_REACH < 0.25, `the lens and hood reach ${LENS_REACH.toFixed(3)} m forward`);
  });
});
