/**
 * Ghana flag construction tests (ADR-007, SPEC §11 item 2). Run with `npm test`.
 * Node's built-in runner; no test dependency.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { GHANA_FLAG, GHANA_FLAG_DESCRIPTION } from "./identity";
import {
  CLOTH_SEGMENTS,
  clothGeometry,
  drape,
  FLAG_CENTRE,
  FLAG_H,
  FLAG_TEX,
  FLAG_W,
  flagBands,
  STAR_INNER_RATIO,
  starPoints,
} from "./flagGeometry";
import { CYC, ROOM } from "./shots";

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
  it("are written nowhere else in src", () => {
    const root = path.resolve(process.cwd(), "src");
    const allowed = new Set([path.join(root, "studio", "identity.ts"), path.join(root, "studio", "flag.test.ts")]);
    const hex = /CF0921|FCD20F|006B3D/i;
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
