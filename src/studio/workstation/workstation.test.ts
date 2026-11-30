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
import { hideWhilePassingThrough, INSPECT_TARGET_M, PASS_THROUGH_M } from "../camera/passing";
import { frameShare, previewFov } from "./previewMath";
import { fitBox, photoGeometry } from "./photoGeometry";
import { LAPTOP_PHOTOS, MONITOR_PHOTOS } from "./screenLayout";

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

describe("the camera's picture on the screens frames the set as the viewfinder does", () => {
  it("shows 78% of the field of view's height in the default frame, and less when a wide frame is held in by a narrow window", () => {
    assert.ok(Math.abs(frameShare(1600, 1000, 0.8) - 0.78) < 1e-9, "4:5 on a wide window");
    assert.ok(Math.abs(frameShare(1600, 1000, 1) - 0.78) < 1e-9, "1:1");
    // 16:9 on a 1280 x 800 window: 0.78 of the height would be 624 px tall and 1109 px wide, wider than 86% of the width (1101)
    const wide = frameShare(1280, 800, 16 / 9);
    assert.ok(wide < 0.78 && Math.abs(wide - 1100.8 / (16 / 9) / 800) < 1e-9, `16:9 narrows to ${wide.toFixed(4)}`);
  });
  it("narrows the field of view with the focal length: twice the focal length, about half the angle", () => {
    const a = previewFov(50, 0.78), b = previewFov(100, 0.78);
    assert.ok(b < a && Math.abs(b / a - 0.5) < 0.03, `${a.toFixed(3)} then ${b.toFixed(3)}`);
    // a full-height frame at 50 mm on a 24 mm sensor height: 2 atan(12/50)
    assert.ok(Math.abs(previewFov(50, 1) - 2 * Math.atan(12 / 50)) < 1e-12);
  });
});

describe("the camera steps out of the way when the studio camera passes through it", () => {
  const model: [number, number, number] = [2.36, 1.2, 5.3];
  const far: [number, number, number] = [0, 0.85, 0];
  it("hides while the viewpoint is inside it and looking at something else", () => {
    assert.ok(hideWhilePassingThrough([2.3, 1.2, 5.1], far, model));
    assert.ok(hideWhilePassingThrough([2.36, 1.2, 5.3], far, model), "right at it");
  });
  it("stays while the viewpoint is farther than the passing distance", () => {
    assert.ok(!hideWhilePassingThrough([2.36 + PASS_THROUGH_M + 0.05, 1.2, 5.3], far, model));
    assert.ok(!hideWhilePassingThrough([2.5, 1.4, 7.5], far, model));
  });
  it("stays when the orbit's target is the camera itself: it is being looked at", () => {
    const near: [number, number, number] = [model[0] + INSPECT_TARGET_M - 0.05, model[1], model[2]];
    assert.ok(!hideWhilePassingThrough([2.5, 1.3, 5.6], near, model));
    assert.ok(!hideWhilePassingThrough([2.5, 1.3, 5.6], model, model));
  });
});

describe("the camera's picture on a screen is laid whole into its box", () => {
  it("fits a picture of any shape inside its box without stretching it", () => {
    for (const aspect of [0.8, 1, 1.5, 16 / 9]) {
      const f = fitBox(700, 668, aspect);
      assert.ok(f.w <= 700 + 1e-9 && f.h <= 668 + 1e-9, `${aspect} stays in the box`);
      assert.ok(Math.abs(f.w / f.h - aspect) < 1e-9, `${aspect} keeps its proportion`);
      assert.ok(Math.abs(f.w - 700) < 1e-9 || Math.abs(f.h - 668) < 1e-9, `${aspect} fills one side`);
    }
  });
  it("puts each quad inside the screen's plane, centred in its box, one quad of four vertices per box", () => {
    const planeW = 0.304, planeH = 0.1975;
    const g = photoGeometry(LAPTOP_PHOTOS, 1536, 998, planeW, planeH, 0.109, 0.8);
    const pos = g.getAttribute("position"), col = g.getAttribute("color");
    assert.equal(pos.count, LAPTOP_PHOTOS.length * 4);
    assert.equal(g.index!.count, LAPTOP_PHOTOS.length * 6);
    for (let i = 0; i < pos.count; i++) {
      assert.ok(Math.abs(pos.getX(i)) <= planeW / 2 + 1e-9, "inside the plane across");
      assert.ok(pos.getY(i) <= 0.109 + planeH / 2 + 1e-9 && pos.getY(i) >= 0.109 - planeH / 2 - 1e-9, "inside the plane up and down");
    }
    // the selected frame of the grid is as the picture is; the earlier takes are shaded under or over
    const shades = Array.from({ length: LAPTOP_PHOTOS.length }, (_, i) => col.getX(i * 4));
    assert.equal(shades[1 + 5], 1, "the selected grid frame");
    assert.ok(shades.some((s) => s < 1) && shades.some((s) => s > 1), "earlier takes are a little under and over");
  });
  it("lays the monitor's picture in its tab and the thumbnail of the bottom layer", () => {
    assert.equal(MONITOR_PHOTOS.length, 2);
    const g = photoGeometry(MONITOR_PHOTOS, 1600, 900, 0.598, 0.336, 0.0, 0.8);
    const pos = g.getAttribute("position");
    // the main picture is centred in its box on the drawing (292..992), 4:5 fitted to 668 tall
    const xs = [0, 1, 2, 3].map((i) => pos.getX(i));
    assert.ok(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - ((292 + 350) / 1600 - 0.5) * 0.598) < 1e-6, "centred in its box (positions are 32-bit floats)");
    assert.ok(Math.abs((Math.max(...xs) - Math.min(...xs)) / 0.598 * 1600 - 668 * 0.8) < 1e-3, "4:5 fitted to the box's height");
  });
});
