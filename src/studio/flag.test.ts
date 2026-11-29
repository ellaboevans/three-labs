/**
 * Ghana flag construction tests (ADR-007, SPEC §11 item 2). Run with `npm test`.
 * Node's built-in runner; no test dependency.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { GHANA_FLAG, GHANA_FLAG_DESCRIPTION, STUDIO_SIGN, US_FLAG, US_FLAG_DESCRIPTION } from "./identity";
import {
  CLOTH_SEGMENTS,
  clothGeometry,
  drape,
  FLAG_CENTRE,
  FLAG_H,
  FLAG_TEX,
  FLAG_W,
  flagBands,
  RIGHT_WALL_BAY,
  STAR_INNER_RATIO,
  starPoints,
  starPolygon,
  US_CLOTH,
  US_FLAG_CENTRE,
  US_FLAG_H,
  US_FLAG_TEX,
  US_FLAG_W,
  US_FLAG_YAW,
  US_SPEC,
  usStars,
  usStripes,
  usUnion,
} from "./flagGeometry";
import { CYC, ROOM, STUDIO_FOV, VIEWS, viewPoint } from "./shots";

const EPS = 1e-9;
const close = (a: number, b: number, eps = EPS, msg?: string) =>
  assert.ok(Math.abs(a - b) <= eps, msg ?? `${a} is not within ${eps} of ${b}`);
const dist = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);

describe("proportion", () => {
  it("is exactly 2:3, 3.0 × 2.0 m", () => {
    assert.equal(FLAG_W, 3.0);
    assert.equal(FLAG_H, 2.0);
    assert.equal(FLAG_W / FLAG_H, 1.5);
  });
  it("texture is 2048 × 1365, 2:3 to within 0.05%", () => {
    assert.deepEqual(FLAG_TEX, { w: 2048, h: 1365 });
    assert.ok(Math.abs(FLAG_TEX.w / FLAG_TEX.h / 1.5 - 1) < 0.0005);
  });
});

describe("bands", () => {
  for (const [label, h] of [["metres", FLAG_H], ["texture px", FLAG_TEX.h]] as const) {
    it(`are red over gold over green, equal thirds (${label})`, () => {
      const b = flagBands(h);
      assert.deepEqual(b.map((x) => x.key), ["red", "gold", "green"]);
      assert.equal(b[0].y0, 0);
      assert.equal(b[2].y1, h);
      close(b[0].y1, h / 3);
      close(b[1].y1, (2 * h) / 3);
      assert.equal(b[0].y1, b[1].y0, "no gap between red and gold");
      assert.equal(b[1].y1, b[2].y0, "no gap between gold and green");
      for (const x of b) close(x.y1 - x.y0, h / 3, 1e-9 * h);
    });
  }
  it("boundaries fall on whole pixels in the texture (455 and 910), so edges are crisp", () => {
    const b = flagBands(FLAG_TEX.h);
    assert.equal(b[0].y1, 455);
    assert.equal(b[1].y1, 910);
  });
});

describe("star", () => {
  for (const [label, w, h] of [["metres", FLAG_W, FLAG_H], ["texture px", FLAG_TEX.w, FLAG_TEX.h]] as const) {
    const pts = starPoints(w, h);
    const outer = pts.filter((_, i) => i % 2 === 0);
    const inner = pts.filter((_, i) => i % 2 === 1);
    const band = h / 3;
    const tol = 1e-9 * h;

    it(`has five points and five inner corners (${label})`, () => {
      assert.equal(pts.length, 10);
      assert.equal(outer.length, 5);
    });

    it(`is upright: one point straight up on the centre line (${label})`, () => {
      const top = pts[0];
      close(top[0], w / 2, tol);
      for (const p of pts.slice(1)) assert.ok(p[1] > top[1], "no vertex is higher than the top point");
    });

    it(`is a regular pentagram (${label})`, () => {
      const cx = outer.reduce((s, p) => s + p[0], 0) / 5;
      const cy = outer.reduce((s, p) => s + p[1], 0) / 5;
      const R = dist(outer[0], [cx, cy]);
      for (const p of outer) close(dist(p, [cx, cy]), R, tol, "outer points on one circle");
      for (const p of inner) close(dist(p, [cx, cy]), R * STAR_INNER_RATIO, tol, "inner points on one circle");
      for (let i = 0; i < 5; i++) close(dist(outer[i], outer[(i + 1) % 5]), dist(outer[0], outer[1]), tol, "equal sides");
      // Each inner corner is where two of the star's straight edges cross: it lies on the
      // line between outer points i and i+2, and on the line between i+1 and i+4.
      for (let i = 0; i < 5; i++) {
        const onLine = (a: [number, number], b: [number, number], p: [number, number]) =>
          Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / dist(a, b);
        assert.ok(onLine(outer[i], outer[(i + 2) % 5], inner[i]) < tol, `inner ${i} on edge ${i}-${i + 2}`);
        assert.ok(onLine(outer[(i + 1) % 5], outer[(i + 4) % 5], inner[i]) < tol, `inner ${i} on edge ${i + 1}-${i + 4}`);
      }
    });

    it(`spans the gold band exactly: top point on its top edge, two lower points on its bottom edge (${label})`, () => {
      const ys = pts.map((p) => p[1]);
      close(Math.min(...ys), band, tol);
      close(Math.max(...ys), 2 * band, tol);
      close(outer[2][1], 2 * band, tol);
      close(outer[3][1], 2 * band, tol);
    });

    it(`is centred in the gold band and mirror-symmetric (${label})`, () => {
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      close((Math.min(...xs) + Math.max(...xs)) / 2, w / 2, tol);
      close((Math.min(...ys) + Math.max(...ys)) / 2, 1.5 * band, tol);
      // vertex k mirrors vertex 10 - k across the vertical centre line
      for (let k = 1; k < 10; k++) {
        close(pts[k][0] + pts[10 - k][0], w, tol);
        close(pts[k][1], pts[10 - k][1], tol);
      }
    });
  }
});

describe("colours", () => {
  it("match the documented construction-sheet set (ADR-007)", () => {
    assert.deepEqual(GHANA_FLAG, { red: "#CF0921", gold: "#FCD20F", green: "#006B3D", black: "#000000" });
  });
  it("US colours match the documented State Department set (ADR-008)", () => {
    assert.deepEqual(US_FLAG, { red: "#B31942", white: "#FFFFFF", blue: "#0A3161" });
  });
  it("are written nowhere else in src", () => {
    const root = path.resolve(process.cwd(), "src");
    const allowed = new Set([path.join(root, "studio", "identity.ts"), path.join(root, "studio", "flag.test.ts")]);
    // Ghana's three colours and the US red and blue. White and black are too common to police.
    const hex = /CF0921|FCD20F|006B3D|B31942|0A3161/i;
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = path.join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(tsx?|css|mjs|js)$/.test(name) && !allowed.has(p) && hex.test(readFileSync(p, "utf8"))) offenders.push(p);
      }
    };
    walk(root);
    assert.deepEqual(offenders, []);
  });
});

describe("placement (SPEC §3)", () => {
  it("hangs on the back wall at centre x −8.0, y 4.3, z −3.0 + 0.04", () => {
    assert.deepEqual(FLAG_CENTRE, [-8.0, 4.3, ROOM.z0 + 0.04]);
    assert.equal(ROOM.z0, -3);
  });
  it("bottom edge is at 3.3 m, clear of the 2.4 m V-flats; top at 5.3 m", () => {
    close(FLAG_CENTRE[1] - FLAG_H / 2, 3.3, 1e-12);
    close(FLAG_CENTRE[1] + FLAG_H / 2, 5.3, 1e-12);
    assert.ok(FLAG_CENTRE[1] - FLAG_H / 2 > 2.4);
  });
  it("is left of the cyc and inside the room", () => {
    assert.ok(FLAG_CENTRE[0] + FLAG_W / 2 < -CYC.halfW);
    assert.ok(FLAG_CENTRE[0] - FLAG_W / 2 > ROOM.x0);
  });
});

/**
 * The Wide view must show the whole flag, not its edge (ADR-007, PHASES "Phase 0b", owner 2026-11-29).
 * "Whole" is the cloth with its rod, finials, cords and picture lamp; "shown" is inside the picture
 * and to the right of the control panel, which covers the left 328 px of the window when open
 * (1 rem inset + 19.5 rem wide). Checked by projecting the flag's box through the view's camera.
 */
describe("the Wide view shows the whole Ghana flag", () => {
  const wide = VIEWS.find((v) => v.key === "wide")!;
  const PANEL_PX = 328;
  // the cloth plus hardware: rod ends and finials reach 0.22 m past the cloth, the lamp's hooks to 5.72 m, the lamp 0.34 m off the wall
  const box = {
    x: [FLAG_CENTRE[0] - FLAG_W / 2 - 0.22, FLAG_CENTRE[0] + FLAG_W / 2 + 0.22],
    y: [FLAG_CENTRE[1] - FLAG_H / 2, FLAG_CENTRE[1] + FLAG_H / 2 + 0.42],
    z: [FLAG_CENTRE[2], FLAG_CENTRE[2] + 0.34],
  };
  const corners = box.x.flatMap((x) => box.y.flatMap((y) => box.z.map((z) => [x, y, z] as [number, number, number])));
  const SIZES: [number, number][] = [[1100, 700], [1280, 720], [1280, 800], [1366, 768], [1440, 900], [1536, 864], [1680, 1050], [1920, 1080], [2560, 1440], [3440, 1440]];

  it("in front of the camera and inside the picture, at desktop window sizes", () => {
    assert.equal(STUDIO_FOV, 45);
    for (const [w, h] of SIZES) {
      for (const c of corners) {
        const q = viewPoint(wide, c, w / h);
        assert.ok(q.depth > 1, `${w}×${h}: in front of the camera`);
        assert.ok(q.x < 0.95 && q.y < 0.92 && q.y > -0.92, `${w}×${h}: inside the picture (${q.x.toFixed(2)}, ${q.y.toFixed(2)})`);
      }
    }
  });

  it("clear of the open control panel by at least 24 px, from 1100 px wide upward", () => {
    for (const [w, h] of SIZES) {
      const left = Math.min(...corners.map((c) => ((viewPoint(wide, c, w / h).x + 1) / 2) * w));
      assert.ok(left >= PANEL_PX + 24, `${w}×${h}: the flag starts at ${left.toFixed(0)} px, the panel ends at ${PANEL_PX}`);
    }
  });

  it("large enough to recognise: the cloth is at least 120 px wide and the star 25 px tall at 1280 × 800", () => {
    const px = (p: [number, number, number]) => viewPoint(wide, p, 1280 / 800);
    const cloth = ((px([FLAG_CENTRE[0] + FLAG_W / 2, FLAG_CENTRE[1], FLAG_CENTRE[2]]).x - px([FLAG_CENTRE[0] - FLAG_W / 2, FLAG_CENTRE[1], FLAG_CENTRE[2]]).x) / 2) * 1280;
    const star = ((px([FLAG_CENTRE[0], FLAG_CENTRE[1] + FLAG_H / 6, FLAG_CENTRE[2]]).y - px([FLAG_CENTRE[0], FLAG_CENTRE[1] - FLAG_H / 6, FLAG_CENTRE[2]]).y) / 2) * 800;
    assert.ok(cloth >= 120, `cloth ${cloth.toFixed(0)} px`);
    assert.ok(star >= 25, `star ${star.toFixed(0)} px`);
  });

  it("is seen from inside the room, looking toward the back wall", () => {
    const [x, y, z] = wide.pos;
    assert.ok(x > ROOM.x0 + 0.6 && x < ROOM.x1 - 0.6 && z > ROOM.z0 + 0.4 && z < ROOM.z1 - 0.6 && y > 0.25 && y < ROOM.h, "inside the walls the Studio camera is kept within");
    assert.ok(wide.target[2] < wide.pos[2]);
  });

  it("viewPoint matches a camera: the target is at the centre, right is +x on screen", () => {
    const v = { pos: [0, 2, 10] as [number, number, number], target: [0, 2, 0] as [number, number, number] };
    const c = viewPoint(v, [0, 2, 0], 1.6);
    assert.ok(Math.abs(c.x) < 1e-12 && Math.abs(c.y) < 1e-12 && Math.abs(c.depth - 10) < 1e-12);
    const edge = viewPoint(v, [10 * Math.tan((22.5 * Math.PI) / 180) * 1.6, 2 + 10 * Math.tan((22.5 * Math.PI) / 180), 0], 1.6);
    assert.ok(Math.abs(edge.x - 1) < 1e-9 && Math.abs(edge.y - 1) < 1e-9, "the picture's top-right corner");
    assert.ok(viewPoint(v, [0, 2, 20], 1.6).depth < 0, "behind the camera");
  });
});

describe("cloth", () => {
  const { positions, uvs, indices } = clothGeometry();
  const nV = positions.length / 3;
  const P = (k: number) => [positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2]];

  it("stays inside the 2k-triangle budget", () => {
    const tris = indices.length / 3;
    assert.equal(tris, CLOTH_SEGMENTS.x * CLOTH_SEGMENTS.y * 2);
    assert.ok(tris <= 2000, `${tris} triangles`);
    assert.equal(nV, (CLOTH_SEGMENTS.x + 1) * (CLOTH_SEGMENTS.y + 1));
    for (const i of indices) assert.ok(i < nV);
  });

  it("keeps the exact 3 × 2 m outline from the front: folds move depth only", () => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < nV; k++) {
      const [x, y] = P(k);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    close(x0, -1.5, 1e-6); close(x1, 1.5, 1e-6);
    close(y0, -1.0, 1e-6); close(y1, 1.0, 1e-6);
    // every row is level and every column is plumb: no skew, no stretch
    const cols = CLOTH_SEGMENTS.x + 1;
    for (let k = 0; k < nV; k++) {
      close(P(k)[0], P(k % cols)[0], 1e-6);
      close(P(k)[1], P(Math.floor(k / cols) * cols)[1], 1e-6);
    }
  });

  it("folds are gentle and never push the cloth behind its plane (0 to 7 cm)", () => {
    for (let k = 0; k < nV; k++) {
      const z = P(k)[2];
      assert.ok(z >= 0 && z <= 0.07, `z = ${z}`);
    }
    for (let i = 0; i <= 100; i++) for (let j = 0; j <= 100; j++) {
      const z = drape(i / 100, j / 100);
      assert.ok(z >= 0 && z <= 0.07);
    }
  });

  it("top edge is pinned flat under the rod", () => {
    for (let i = 0; i <= 100; i++) close(drape(i / 100, 0), 0.008, 1e-12);
  });

  it("faces the room: every triangle is counter-clockwise seen from +Z", () => {
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [P(indices[t]), P(indices[t + 1]), P(indices[t + 2])];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      assert.ok(cross > 0, `triangle ${t / 3} faces the wall`);
    }
  });

  it("is not mirrored or upside down: u grows left to right, v = 1 on the top edge", () => {
    for (let k = 0; k < nV; k++) {
      const [x, y] = P(k);
      close(uvs[k * 2], x / FLAG_W + 0.5, 1e-6);
      close(uvs[k * 2 + 1], y / FLAG_H + 0.5, 1e-6);
    }
  });
});

describe("accessibility", () => {
  it("has the ADR-007 description", () => {
    assert.equal(GHANA_FLAG_DESCRIPTION, "Flag of Ghana: red, gold and green horizontal stripes with a black star");
  });
});

/* ------------------------------------------------------------------ */
/* The flag of the United States (ADR-008)                             */
/* ------------------------------------------------------------------ */

describe("US flag: proportion and size", () => {
  it("is 1.9:1 (Executive Order 10834), 3.8 × 2.0 m", () => {
    assert.equal(US_FLAG_W / US_FLAG_H, 1.9);
    close(US_FLAG_W, 3.8, 1e-12);
  });
  it("texture is exactly 1.9:1 and 13 whole-pixel stripes tall", () => {
    assert.deepEqual(US_FLAG_TEX, { w: 2470, h: 1300 });
    assert.equal(US_FLAG_TEX.w / US_FLAG_TEX.h, 1.9);
    assert.equal(US_FLAG_TEX.h % 13, 0);
  });
  it("has the same hoist and centre height as the Ghana flag (4 U.S.C. §7(g))", () => {
    assert.equal(US_FLAG_H, FLAG_H);
    assert.equal(US_FLAG_CENTRE[1], FLAG_CENTRE[1]);
  });
});

describe("US flag: stripes", () => {
  for (const [label, h] of [["metres", US_FLAG_H], ["texture px", US_FLAG_TEX.h]] as const) {
    it(`are thirteen equal stripes, red at top and bottom, alternating (${label})`, () => {
      const s = usStripes(h);
      assert.equal(s.length, 13);
      assert.equal(s[0].color, "red");
      assert.equal(s[12].color, "red");
      s.forEach((x, i) => assert.equal(x.color, i % 2 === 0 ? "red" : "white"));
      assert.equal(s.filter((x) => x.color === "red").length, 7);
      assert.equal(s[0].y0, 0);
      close(s[12].y1, h, 1e-9 * h);
      for (let i = 1; i < 13; i++) assert.equal(s[i].y0, s[i - 1].y1, "no gaps");
      for (const x of s) close(x.y1 - x.y0, h / 13, 1e-9 * h);
    });
  }
  it("boundaries fall on whole pixels in the texture", () => {
    for (const x of usStripes(US_FLAG_TEX.h)) assert.ok(Number.isInteger(x.y0) && Number.isInteger(Math.round(x.y1 * 1e9) / 1e9));
  });
});

describe("US flag: union", () => {
  const h = US_FLAG_TEX.h;
  const u = usUnion(h);
  it("is in the top hoist corner (top-left on the face)", () => {
    assert.equal(u.x0, 0);
    assert.equal(u.y0, 0);
  });
  it("is seven stripes tall, ending on top of the eighth (white) stripe", () => {
    const s = usStripes(h);
    close(u.y1, s[6].y1, 1e-9);
    assert.equal(s[7].color, "white");
    close(u.y1 / h, 7 / 13, 1e-12);
  });
  it("is 0.76 of the hoist wide, which is 2/5 of the fly", () => {
    close(u.x1 / h, 0.76, 1e-12);
    close(u.x1 / US_FLAG_TEX.w, 0.4, 1e-12);
  });
});

describe("US flag: stars", () => {
  const h = US_FLAG_TEX.h;
  const { centres, R } = usStars(h);
  const u = usUnion(h);
  it("are fifty, in nine rows alternating six and five, starting with six", () => {
    assert.equal(centres.length, 50);
    const rows = new Map<number, number>();
    for (const [, y] of centres) rows.set(Math.round(y * 1e6), (rows.get(Math.round(y * 1e6)) ?? 0) + 1);
    assert.deepEqual([...rows.values()], [6, 5, 6, 5, 6, 5, 6, 5, 6]);
  });
  it("are 0.0616 of the hoist across (outer diameter)", () => {
    close((2 * R) / h, 0.0616, 1e-12);
  });
  it("spacing matches the order's printed values: rows 0.054, columns 0.063 of the hoist", () => {
    const ys = [...new Set(centres.map(([, y]) => Math.round(y * 1e6) / 1e6))];
    const xs = [...new Set(centres.map(([x]) => Math.round(x * 1e6) / 1e6))].sort((a, b) => a - b);
    assert.equal(ys.length, 9);
    assert.equal(xs.length, 11);
    assert.equal(Math.round(((ys[1] - ys[0]) / h) * 1000) / 1000, 0.054);
    assert.equal(Math.round(((xs[1] - xs[0]) / h) * 1000) / 1000, 0.063);
    close(ys[0] - u.y0, u.y1 - ys[8], 1e-6, "even top and bottom margins");
    close(xs[0] - u.x0, u.x1 - xs[10], 1e-6, "even side margins");
  });
  it("all sit inside the union, clear of its edges", () => {
    for (const [x, y] of centres) {
      assert.ok(x - R > u.x0 && x + R < u.x1 && y - R > u.y0 && y + R < u.y1);
    }
  });
  it("are upright and regular", () => {
    for (const [x, y] of centres) {
      const pts = starPolygon(x, y, R);
      close(pts[0][0], x, 1e-9);
      close(pts[0][1], y - R, 1e-9);
      for (let k = 1; k < 10; k++) close(pts[k][0] + pts[10 - k][0], 2 * x, 1e-9);
    }
  });
});

describe("US flag: placement (SPEC §3, ADR-008)", () => {
  // Same rotation three.js applies for rotation.y = yaw.
  const rot = ([x, y, z]: [number, number, number]): [number, number, number] => [
    x * Math.cos(US_FLAG_YAW) + z * Math.sin(US_FLAG_YAW),
    y,
    -x * Math.sin(US_FLAG_YAW) + z * Math.cos(US_FLAG_YAW),
  ];
  it("hangs on the right wall, 7 cm off the brick like the Ghana flag", () => {
    close(US_FLAG_CENTRE[0], ROOM.x1 - 0.07, 1e-12);
    close(FLAG_CENTRE[2] - (ROOM.z0 - 0.03), 0.07, 1e-12);
  });
  it("faces into the room", () => {
    const n = rot([0, 0, 1]);
    close(n[0], -1, 1e-12);
    close(n[2], 0, 1e-12);
  });
  it("is not mirrored: the union (the face's left edge) is at the observer's left, toward the back corner (4 U.S.C. §7(i))", () => {
    // Facing the wall (+X), the observer's left is −Z. The face's left edge is local −x.
    const left = rot([-US_FLAG_W / 2, 0, 0]);
    const right = rot([US_FLAG_W / 2, 0, 0]);
    assert.ok(left[2] < right[2]);
  });
  it("fits the bay between the back corner and the roll-up door with at least 0.8 m either side", () => {
    const z0 = US_FLAG_CENTRE[2] - US_FLAG_W / 2;
    const z1 = US_FLAG_CENTRE[2] + US_FLAG_W / 2;
    assert.ok(z0 - RIGHT_WALL_BAY.z0 >= 0.8, `corner gap ${z0 - RIGHT_WALL_BAY.z0}`);
    assert.ok(RIGHT_WALL_BAY.z1 - z1 >= 0.8, `door gap ${RIGHT_WALL_BAY.z1 - z1}`);
    close(z0 - RIGHT_WALL_BAY.z0, RIGHT_WALL_BAY.z1 - z1, 0.002, "centred in the bay");
  });
});

describe("US flag: cloth", () => {
  const { positions, indices } = clothGeometry(CLOTH_SEGMENTS.x, CLOTH_SEGMENTS.y, US_CLOTH);
  it("stays inside the 2k-triangle budget", () => {
    assert.ok(indices.length / 3 <= 2000);
  });
  it("keeps the exact 3.8 × 2.0 m outline from the front", () => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < positions.length; k += 3) {
      x0 = Math.min(x0, positions[k]); x1 = Math.max(x1, positions[k]);
      y0 = Math.min(y0, positions[k + 1]); y1 = Math.max(y1, positions[k + 1]);
    }
    close(x0, -1.9, 1e-6); close(x1, 1.9, 1e-6);
    close(y0, -1.0, 1e-6); close(y1, 1.0, 1e-6);
  });
  it("uses a whole number of swags, so both side edges hang the same", () => {
    assert.ok(Number.isInteger(US_CLOTH.swags));
    close(drape(0, 0.5, US_CLOTH.swags), drape(1, 0.5, US_CLOTH.swags), 1e-9);
  });
});

describe("US flag: spec constants", () => {
  it("match Executive Order 10834", () => {
    assert.deepEqual(
      { fly: US_SPEC.fly, union: US_SPEC.unionFly, star: US_SPEC.starDiameter, stripes: US_SPEC.stripes },
      { fly: 1.9, union: 0.76, star: 0.0616, stripes: 13 },
    );
  });
});

describe("identity text", () => {
  it("has the US flag description", () => {
    assert.match(US_FLAG_DESCRIPTION, /^Flag of the United States: /);
  });
  it("the studio sign reads SMALL GOD’S STUDIO (typographic apostrophe)", () => {
    assert.equal(STUDIO_SIGN, "SMALL GOD\u2019S STUDIO");
  });
});
