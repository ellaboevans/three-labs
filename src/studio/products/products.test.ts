/** Product tests (SPEC §8, PRD-005, ADR-006): the abstraction, framing, shapes, the credit and the document's product commands. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { apply, defaultDoc, parseDoc, reduce, startHistory, undo, validateDoc, type Command, type StudioDoc } from "../doc";
import { PRESETS } from "../lights";
import { MATERIAL_LIBRARY, GEM_DEFS, METALS } from "../materials";
import { SHOTS } from "../shots";
import {
  BOTTLE_REF_CM,
  cmToSet,
  DEFAULT_BOTTLE,
  DEFAULT_WATCH,
  fitImport,
  frameOf,
  importMaxHeightCm,
  IMPORT_MAX_WIDTH_CM,
  POSE_LIMITS,
  PRESET_IDS,
  productOf,
  RING_CM,
  RUNG_INFO,
  SET_SCALE,
  shotPose,
  TURNTABLE_RADIUS,
  WATCH_CM,
  type ImportRef,
  type MaterialClass,
} from "./catalog";
import { WATCH_TRIBUTE_CREDIT } from "./credit";
import { brilliantCut, CUT } from "./gemGeometry";
import { bottleShape, CAP_H, handAngles, HEAD_Z, LUG_Z, RING_MM, STRAP_ATTACH_Y, strapMesh, strapPoint, WATCH_MM, WATCH_TIME } from "./shapes";

const run = (cmds: Command[], doc = defaultDoc()) => cmds.reduce(reduce, doc);
const subjectOf = (id: (typeof PRESET_IDS)[number]) => run([{ type: "setProduct", id }]).subject;
const IMPORT: ImportRef = { key: "0123456789abcdef", name: "chair.glb", heightCm: 9, aspect: 0.8 };

describe("product abstraction", () => {
  it("every preset is described the same way, with its pivot at the base", () => {
    for (const id of PRESET_IDS) {
      const p = productOf(subjectOf(id));
      assert.equal(p.id, id);
      assert.equal(p.rung, "preset");
      assert.equal(p.geometry, "procedural");
      assert.equal(p.pivot, "base");
      assert.ok(p.heightCm > 0 && p.collision.heightCm === p.heightCm && p.collision.radiusCm > 0);
      assert.ok(p.detailCm > 0 && p.detailCm <= p.heightCm);
      assert.ok(p.materials.length > 0);
      assert.ok(RUNG_INFO[p.rung].limits.length > 10, "every rung says what it can do (RULES 7)");
    }
  });
  it("uses only material classes that exist in the library, and all seven are used", () => {
    const used = new Set<MaterialClass>(["plastic"]); // the turntable's acrylic
    for (const id of PRESET_IDS) {
      for (const m of productOf(subjectOf(id)).materials) {
        assert.ok(MATERIAL_LIBRARY[m]?.length > 0, `${id}: ${m}`);
        used.add(m);
      }
    }
    assert.deepEqual([...used].sort(), ["fabric", "gem", "glass", "matte", "metal", "paper", "plastic"]);
  });
  it("real-world sizes are plausible and every preset fits on the turntable", () => {
    const sizes = Object.fromEntries(PRESET_IDS.map((id) => [id, productOf(subjectOf(id))]));
    assert.ok(sizes.bottle.heightCm > 10 && sizes.bottle.heightCm < 16, "a perfume bottle");
    assert.ok(sizes.watch.heightCm > 5 && sizes.watch.heightCm < 8, "a watch standing on its strap");
    assert.ok(sizes.ring.heightCm > 2 && sizes.ring.heightCm < 3.2, "a ring");
    assert.ok(sizes.ring.heightCm < sizes.watch.heightCm && sizes.watch.heightCm < sizes.bottle.heightCm);
    for (const p of Object.values(sizes)) assert.ok(frameOf(p).radius < TURNTABLE_RADIUS);
    assert.equal(WATCH_MM.caseR * 2, 40, "a 40 mm case");
    assert.equal(RING_MM.gemR * 2, 6.5, "a one-carat round brilliant");
  });
  it("one scale for every product: set units are real centimetres times the same factor", () => {
    assert.equal(cmToSet(100), SET_SCALE);
    assert.ok(Math.abs(cmToSet(BOTTLE_REF_CM) - 1.828) < 1e-12, "the existing bottle is unchanged");
    assert.ok(Math.abs(frameOf(productOf(subjectOf("ring"))).height - cmToSet(RING_CM.height)) < 1e-12);
    assert.ok(Math.abs(frameOf(productOf(subjectOf("watch"))).height - cmToSet(WATCH_CM.height)) < 1e-12);
  });
});

describe("the watch's credit (RULES 6)", () => {
  it("is exactly the decided line", () => {
    assert.equal(WATCH_TRIBUTE_CREDIT, "Unofficial fan tribute to a watch from Caveman Watches, with the maker's name and the Ghana coat of arms on the dial. Not affiliated with or endorsed by the brand.");
    assert.equal(productOf(subjectOf("watch")).credit, WATCH_TRIBUTE_CREDIT);
  });
  it("only the watch carries it", () => {
    assert.equal(productOf(subjectOf("bottle")).credit, undefined);
    assert.equal(productOf(subjectOf("ring")).credit, undefined);
  });
  it("the brand is named in exactly one source file, so it can be removed in one edit", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = path.join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|js|mjs|css|json)$/.test(f) && !/\.test\.ts$/.test(f) && /caveman/i.test(readFileSync(p, "utf8"))) hits.push(p);
      }
    };
    for (const d of ["src", "scripts", "public"]) {
      try {
        walk(path.join(process.cwd(), d));
      } catch {
        /* a folder that does not exist has no mentions */
      }
    }
    assert.deepEqual(hits.map((h) => path.relative(process.cwd(), h)), [path.join("src", "studio", "products", "credit.ts")]);
  });
});

describe("shots fitted to the product", () => {
  it("the reference bottle gets every shot unchanged", () => {
    const f = frameOf(productOf(defaultDoc().subject));
    for (const s of SHOTS) assert.deepEqual(shotPose(s, f), s.pose, s.key);
  });
  it("every preset survives every shot: inside the camera's limits, aimed at the product, not inside it", () => {
    for (const id of PRESET_IDS) {
      const f = frameOf(productOf(subjectOf(id)));
      for (const s of SHOTS) {
        const p = shotPose(s, f);
        for (const k of ["az", "h", "dist", "focal", "aperture", "ty"] as const) {
          assert.ok(p[k] >= POSE_LIMITS[k][0] && p[k] <= POSE_LIMITS[k][1], `${id}/${s.key}: ${k} = ${p[k]}`);
        }
        assert.ok(p.ty >= 0.08 && p.ty <= 0.08 + f.height + 1e-9, `${id}/${s.key}: aims at the product (ty ${p.ty})`);
        const camDist = Math.hypot(p.dist, p.h - p.ty);
        assert.ok(camDist > f.radius * 1.5, `${id}/${s.key}: the lens is outside the product (${camDist})`);
        assert.equal(p.focal, s.pose.focal);
        assert.equal(p.aperture, s.pose.aperture);
      }
    }
  });
  it("a smaller product is shot from closer, and the macro looks at its detail", () => {
    const ring = frameOf(productOf(subjectOf("ring")));
    const hero = SHOTS.find((s) => s.key === "hero")!;
    const macro = SHOTS.find((s) => s.key === "macro")!;
    assert.ok(shotPose(hero, ring).dist < hero.pose.dist / 3);
    assert.ok(Math.abs(shotPose(macro, ring).ty - (0.08 + cmToSet(RING_CM.detail))) < 0.002, "aimed at the stone");
    // the stone fills a good part of the macro frame: frame height = 2 * distance * 12 / focal
    const p = shotPose(macro, ring);
    const frameH = (2 * Math.hypot(p.dist, p.h - p.ty) * 12) / p.focal;
    const stone = cmToSet(RING_MM.gemR * 2 / 10);
    assert.ok(stone / frameH > 0.4 && stone / frameH < 1.2, `stone is ${(stone / frameH).toFixed(2)} of the frame height`);
  });
});

describe("document: product commands", () => {
  const valid = (d: StudioDoc) => {
    const r = parseDoc(JSON.stringify(d));
    assert.ok(r.ok, !r.ok ? r.error : "");
    assert.deepEqual(r.ok && r.doc, d);
  };
  it("switching product re-composes the current shot for it, and is one undo step", () => {
    let h = startHistory(defaultDoc());
    h = apply(h, { type: "goShot", shot: "macro" }, 0);
    h = apply(h, { type: "setProduct", id: "ring" }, 5000);
    assert.equal(h.present.subject.id, "ring");
    assert.equal(h.present.camera.shot, "macro");
    assert.deepEqual(h.present.camera.pose, shotPose(SHOTS.find((s) => s.key === "macro")!, frameOf(productOf(h.present.subject))));
    valid(h.present);
    h = undo(h);
    assert.equal(h.present.subject.id, "bottle");
    assert.deepEqual(h.present.camera.pose, SHOTS.find((s) => s.key === "macro")!.pose);
  });
  it("a hand-set pose becomes the hero shot when the product changes, and is kept when only its size does", () => {
    const custom = run([{ type: "setPose", patch: { az: 40 } }]);
    assert.equal(custom.camera.shot, null);
    assert.equal(run([{ type: "setProduct", id: "watch" }], custom).camera.shot, "hero");
    const taller = run([{ type: "setBottle", patch: { heightCm: 14 } }], custom);
    assert.equal(taller.camera.shot, null);
    assert.deepEqual(taller.camera.pose, custom.camera.pose);
  });
  it("every preset, shot and lighting preset combination is a valid document", () => {
    for (const id of PRESET_IDS) for (const s of SHOTS) for (const p of Object.keys(PRESETS)) {
      valid(run([{ type: "setProduct", id }, { type: "applyPreset", key: p }, { type: "goShot", shot: s.key }, { type: "setMode", mode: "camera" }]));
    }
  });
  it("parameters are clamped or ignored, never invalid", () => {
    const d = run([
      { type: "setBottle", patch: { heightCm: 99, shoulder: -3, tint: "red", liquid: "#123456" } },
      { type: "setWatch", patch: { metal: "plutonium" as never, dial: "#abcdef", strap: "nope" } },
      { type: "setRing", patch: { metal: "rose", gem: "glass" as never } },
      { type: "setProduct", id: "spaceship" as never },
    ]);
    assert.equal(d.subject.bottle.heightCm, 15);
    assert.equal(d.subject.bottle.shoulder, 0);
    assert.equal(d.subject.bottle.tint, DEFAULT_BOTTLE.tint);
    assert.equal(d.subject.bottle.liquid, "#123456");
    assert.deepEqual(d.subject.watch, { metal: DEFAULT_WATCH.metal, dial: "#abcdef", strap: DEFAULT_WATCH.strap });
    assert.deepEqual(d.subject.ring, { metal: "rose", gem: "diamond" });
    assert.equal(d.subject.id, "bottle");
    valid(d);
  });
  it("parameters of a preset are kept while another is on the turntable", () => {
    const d = run([{ type: "setRing", patch: { gem: "ruby" } }, { type: "setProduct", id: "watch" }, { type: "setProduct", id: "ring" }]);
    assert.equal(d.subject.ring.gem, "ruby");
  });
  it("the import cannot be selected before there is one, and a bad reference is ignored", () => {
    assert.equal(run([{ type: "setProduct", id: "import" }]).subject.id, "bottle");
    assert.equal(run([{ type: "setImport", ref: { ...IMPORT, key: "../../etc" } }]).subject.id, "bottle");
    assert.equal(run([{ type: "setImport", ref: { ...IMPORT, heightCm: NaN } }]).subject.id, "bottle");
  });
  it("an import goes on the turntable, is framed, and its height is limited to what fits", () => {
    const d = run([{ type: "setImport", ref: IMPORT }]);
    assert.equal(d.subject.id, "import");
    assert.deepEqual(d.subject.import, IMPORT);
    assert.equal(productOf(d.subject).rung, "import");
    assert.equal(d.camera.shot, "hero");
    valid(d);
    const wide = run([{ type: "setImport", ref: { ...IMPORT, aspect: 4, heightCm: 20 } }]);
    assert.equal(wide.subject.import!.heightCm, importMaxHeightCm(4));
    assert.ok(wide.subject.import!.heightCm * 4 <= IMPORT_MAX_WIDTH_CM + 1e-9);
    assert.equal(run([{ type: "setImportHeight", heightCm: 500 }], d).subject.import!.heightCm, importMaxHeightCm(IMPORT.aspect));
    valid(run([{ type: "setImportHeight", heightCm: 500 }], d));
  });
  it("sliders coalesce into one undo step", () => {
    let h = startHistory(defaultDoc());
    for (let i = 0; i < 5; i++) h = apply(h, { type: "setBottle", patch: { heightCm: 11 + i * 0.1 } }, i * 50);
    assert.equal(h.past.length, 1);
  });
  it("a version 1 setup (bottle only) is upgraded, not rejected", () => {
    const v1 = JSON.parse(JSON.stringify(defaultDoc()));
    v1.v = 1;
    v1.subject = { id: "bottle", spin: true };
    const r = validateDoc(v1);
    assert.ok(r.ok, !r.ok ? r.error : "");
    assert.deepEqual(r.ok && r.doc, { ...defaultDoc(), subject: { ...defaultDoc().subject, spin: true } });
  });
  it("validation names a bad product field and refuses an import with no model", () => {
    const bad = (mutate: (s: Record<string, Record<string, unknown>>) => void) => {
      const d = JSON.parse(JSON.stringify(defaultDoc()));
      mutate(d.subject);
      return parseDoc(JSON.stringify(d));
    };
    const rejects = (r: ReturnType<typeof parseDoc>, match: RegExp) => {
      assert.equal(r.ok, false);
      assert.match(!r.ok ? r.error : "", match);
    };
    rejects(bad((s) => (s.bottle.heightCm = 400)), /subject\.bottle\.heightCm/);
    rejects(bad((s) => (s.watch.metal = "tin")), /subject\.watch\.metal/);
    rejects(bad((s) => (s.ring.gem = "glass")), /subject\.ring\.gem/);
    rejects(bad((s) => ((s as Record<string, unknown>).id = "import")), /no imported model/);
    rejects(bad((s) => ((s as Record<string, unknown>).import = { ...IMPORT, key: "<script>" })), /subject\.import\.key/);
    rejects(bad((s) => ((s as Record<string, unknown>).import = { ...IMPORT, heightCm: 90 })), /subject\.import\.heightCm/);
  });
});

describe("import scale sanity", () => {
  it("a model at a real size that fits is shown at that size", () => {
    assert.deepEqual(fitImport(0.1, 0.5), { heightCm: 10, fitted: "none" });
    assert.deepEqual(fitImport(0.025, 0.9), { heightCm: 2.5, fitted: "none" });
  });
  it("a model too large for the tabletop set is shrunk to fit, and one too small is enlarged", () => {
    assert.equal(fitImport(1.8, 0.4).fitted, "shrunk"); // a 1.8 m figure
    assert.ok(fitImport(1.8, 0.4).heightCm <= 12);
    assert.equal(fitImport(100, 1).fitted, "shrunk"); // authored in millimetres by mistake
    assert.equal(fitImport(0.0001, 1).fitted, "enlarged");
    const wide = fitImport(0.5, 5);
    assert.ok(wide.heightCm * 5 <= IMPORT_MAX_WIDTH_CM + 1e-9, "its width fits the turntable");
  });
});

describe("bottle shape", () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  it("the default parameters give the bottle the studio has always had", () => {
    const s = bottleShape(DEFAULT_BOTTLE);
    const glass = [[0.001, 0], [0.4, 0], [0.46, 0.05], [0.47, 0.2], [0.47, 0.95], [0.45, 1.05], [0.38, 1.15], [0.26, 1.25], [0.17, 1.33], [0.15, 1.4], [0.15, 1.55], [0.17, 1.58], [0.17, 1.6]];
    const liquid = [[0.001, 0.07], [0.4, 0.07], [0.44, 0.11], [0.44, 0.95], [0.42, 1.03], [0.35, 1.1], [0.001, 1.1]];
    s.glass.forEach(([r, y], i) => (near(r, glass[i][0]), near(y, glass[i][1])));
    s.liquid.forEach(([r, y], i) => (near(r, liquid[i][0]), near(y, liquid[i][1])));
    near(s.capY, 1.6);
    near(s.collarY, 1.47);
    near(s.labelY, 0.72);
    near(s.height, 1.828);
  });
  it("is always exactly the height asked for, rises monotonically, and keeps the liquid inside the glass", () => {
    for (const heightCm of [10.5, 11.425, 13, 15]) for (const shoulder of [0, 0.25, 0.5, 0.75, 1]) {
      const s = bottleShape({ heightCm, shoulder });
      near(s.capY + CAP_H, cmToSet(heightCm));
      for (let i = 1; i < s.glass.length; i++) assert.ok(s.glass[i][1] >= s.glass[i - 1][1] - 1e-9, `glass rises (${heightCm}, ${shoulder})`);
      const glassR = (y: number) => {
        for (let i = 1; i < s.glass.length; i++) {
          const [r0, y0] = s.glass[i - 1], [r1, y1] = s.glass[i];
          if (y >= y0 && y <= y1 && y1 > y0) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
        }
        return 0;
      };
      for (const [r, y] of s.liquid) if (y > 0.2) assert.ok(r < glassR(y), `liquid inside glass at y ${y} (${heightCm}, ${shoulder})`);
      // the label stays on the straight body, within the small overlap the original has
      const bodyTop = s.glass[4][1];
      assert.ok(s.labelY + s.labelH / 2 <= bodyTop + 0.03 && s.labelY - s.labelH / 2 >= 0.2, `label on the body (${heightCm}, ${shoulder})`);
    }
  });
  it("the shoulder parameter changes the shoulder's length", () => {
    const len = (shoulder: number) => {
      const s = bottleShape({ heightCm: 14, shoulder });
      return s.glass[8][1] - s.glass[4][1];
    };
    assert.ok(len(0) > len(0.5) && len(0.5) > len(1));
  });
});

describe("watch", () => {
  it("the hands show 10:10", () => {
    assert.equal(WATCH_TIME.h, 10);
    assert.equal(WATCH_TIME.m, 10);
    const a = handAngles(WATCH_TIME);
    assert.ok(Math.abs(a.minute - (60 + WATCH_TIME.s / 10)) < 1e-9, "minute hand just past the 2");
    assert.ok(Math.abs(a.hour - (305 + WATCH_TIME.s / 120)) < 1e-9, "hour hand just past the 10");
    // the two hands are close to mirror images about 12 o'clock, which is why 10:10 is used
    assert.ok(Math.abs(360 - a.hour - a.minute) < 10);
    assert.ok(a.second > 150 && a.second < 270, "seconds hand rests in the lower half, clear of the others");
  });
  it("hand angles are right at known times", () => {
    assert.deepEqual(handAngles({ h: 3, m: 0, s: 0 }), { hour: 90, minute: 0, second: 0 });
    assert.deepEqual(handAngles({ h: 12, m: 30, s: 0 }), { hour: 15, minute: 180, second: 0 });
    assert.deepEqual(handAngles({ h: 6, m: 15, s: 30 }), { hour: 187.75, minute: 93, second: 180 });
  });
  it("the strap is held between the lugs: an open arc whose two ends are pinned at the lugs and which runs round behind", () => {
    const [yLow, zLow] = strapPoint(0), [yHigh, zHigh] = strapPoint(1);
    // one end at each lug, the same distance from the case's middle, at the same depth
    assert.ok(Math.abs(yLow + STRAP_ATTACH_Y) < 1e-9 && Math.abs(yHigh - STRAP_ATTACH_Y) < 1e-9, "the ends are STRAP_ATTACH_Y either side of the middle");
    assert.ok(Math.abs(zLow - zHigh) < 1e-9);
    // in the case's own frame the ends are at the lugs' middle height, where the spring bars are
    assert.ok(Math.abs(zHigh - HEAD_Z - LUG_Z) < 1e-9, "the strap's ends meet the lugs");
    // the strap fits between the lugs: the lugs' inner faces are 10.2 mm from the middle (a 3 mm lug centred 11.7 mm out)
    assert.ok(WATCH_MM.strapW / 2 <= 11.7 - 1.5, `a ${WATCH_MM.strapW} mm strap fits between the lugs`);
    // the lugs reach past the strap's end: they run from 16.45 to 25.95 mm along, so the end at STRAP_ATTACH_Y is inside them
    assert.ok(STRAP_ATTACH_Y > 16.45 && STRAP_ATTACH_Y < 25.95);
    // and the ends are clear of the case itself
    assert.ok(STRAP_ATTACH_Y > WATCH_MM.caseR, "the ends sit beyond the case's edge");
    let maxY = 0, minZ = Infinity;
    for (let i = 0; i <= 400; i++) {
      const [y, z] = strapPoint(i / 400);
      maxY = Math.max(maxY, Math.abs(y));
      minZ = Math.min(minZ, z);
      // the front of the loop is left open: nothing of the strap crosses in front of the case's back, over the case
      if (Math.abs(y) < WATCH_MM.caseR) assert.ok(z < HEAD_Z - 1, `the strap crosses behind the case at y ${y.toFixed(1)}`);
    }
    assert.ok(Math.abs(maxY - WATCH_MM.loopA) < 0.05 && Math.abs(minZ + WATCH_MM.loopB) < 0.05, "round the back it is the full loop");
    assert.ok(WATCH_MM.loopA * 2 > WATCH_MM.caseR * 2 + 10, "the loop is taller than the case and its lugs");
    const m = strapMesh(60);
    assert.equal(m.positions.length / 3, 61 * m.ring + 2, "the sides, and a middle point for each end");
    assert.equal(m.indices.length, 60 * m.ring * 6 + 2 * m.ring * 3, "the sides and the two end fans");
    assert.ok(Math.max(...m.indices) < m.positions.length / 3);
    assert.ok(m.positions.every(Number.isFinite));
    const xs = m.positions.filter((_, i) => i % 3 === 0);
    assert.equal(Math.max(...xs) - Math.min(...xs), WATCH_MM.strapW);
  });
});

describe("gem: round brilliant cut", () => {
  const cut = brilliantCut(1);
  const count = (k: string) => cut.facets.filter((f) => f.kind === k).length;
  it("has the 57 facets of a round brilliant (no culet facet) plus the girdle", () => {
    assert.equal(count("table"), 1);
    assert.equal(count("star"), 8);
    assert.equal(count("bezel"), 8);
    assert.equal(count("upperGirdle"), 16);
    assert.equal(count("lowerGirdle"), 16);
    assert.equal(count("main"), 8);
    assert.equal(cut.facets.length - count("girdle"), 57);
    assert.equal(count("girdle"), 16);
  });
  it("every facet is flat", () => {
    for (const f of cut.facets) {
      const [a, b, c] = f.points;
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(n[0], n[1], n[2]);
      for (const p of f.points.slice(3)) {
        const d = ((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1] + (p[2] - a[2]) * n[2]) / l;
        assert.ok(Math.abs(d) < 1e-9, `${f.kind} is flat (off by ${d})`);
      }
    }
  });
  it("has standard proportions: table 55%, crown 16.2% and pavilion 43% of the diameter", () => {
    assert.equal(CUT.table, 0.55);
    assert.ok(Math.abs(cut.levels.table / 2 - 0.162) < 1e-9);
    assert.ok(Math.abs((cut.levels.girdleBottom - cut.levels.culet) / 2 - 0.43) < 1e-9);
    const r = Math.max(...cut.shell.positions.filter((_, i) => i % 3 !== 1).map(Math.abs));
    assert.ok(Math.abs(r - 1) < 1e-9, "girdle radius is R");
  });
  it("the surface is closed and its facets face outward with unit normals", () => {
    const P = cut.shell.positions, N = cut.shell.normals;
    assert.equal(P.length % 9, 0);
    assert.equal(P.length, N.length);
    // closed: every edge is shared by exactly two triangles
    const edges = new Map<string, number>();
    const key = (i: number) => `${P[i * 3].toFixed(6)},${P[i * 3 + 1].toFixed(6)},${P[i * 3 + 2].toFixed(6)}`;
    for (let t = 0; t < P.length / 9; t++) for (let k = 0; k < 3; k++) {
      const a = key(t * 3 + k), b = key(t * 3 + ((k + 1) % 3));
      const e = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
    assert.ok([...edges.values()].every((n) => n === 2), "watertight");
    const mid = (cut.levels.table + cut.levels.culet) / 2;
    for (let i = 0; i < P.length / 3; i++) {
      const n = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
      assert.ok(Math.abs(Math.hypot(n[0], n[1], n[2]) - 1) < 1e-9);
    }
    for (let t = 0; t < P.length / 9; t++) {
      const c = [0, 1, 2].map((k) => (P[t * 9 + k] + P[t * 9 + 3 + k] + P[t * 9 + 6 + k]) / 3);
      const out = c[0] * N[t * 9] + (c[1] - mid) * N[t * 9 + 1] + c[2] * N[t * 9 + 2];
      assert.ok(out > 0, "normal points away from the stone");
    }
  });
  it("the mirrors under the surface: every facet returns light, each piece in its own direction", () => {
    const { positions: P, normals: N, colors: C } = cut.fire;
    const g = cut.fireGroups;
    // 32 pavilion triangles and 40 crown triangles, each split in four; the pavilion twice (seen from above and from outside)
    assert.deepEqual([g.inner[1], g.crown[1], g.outer[1], g.girdle[1]], [128, 160, 128, 32]);
    assert.equal(P.length / 9, 448);
    assert.equal(C!.length, P.length);
    assert.ok(P.every(Number.isFinite) && N.every(Number.isFinite));
    const tri = (t: number) => ({
      n: [N[t * 9], N[t * 9 + 1], N[t * 9 + 2]],
      c: [0, 1, 2].map((k) => (P[t * 9 + k] + P[t * 9 + 3 + k] + P[t * 9 + 6 + k]) / 3),
      face: (() => {
        const u = [P[t * 9 + 3] - P[t * 9], P[t * 9 + 4] - P[t * 9 + 1], P[t * 9 + 5] - P[t * 9 + 2]];
        const v = [P[t * 9 + 6] - P[t * 9], P[t * 9 + 7] - P[t * 9 + 1], P[t * 9 + 8] - P[t * 9 + 2]];
        return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      })(),
    });
    const dirs = new Set<string>();
    for (let t = 0; t < 448; t++) {
      const { n } = tri(t);
      assert.ok(Math.abs(Math.hypot(n[0], n[1], n[2]) - 1) < 1e-9, "unit normal");
      for (let k = 1; k < 3; k++) assert.equal(N[t * 9 + k * 3 + 1], n[1], "flat: one normal per piece");
      dirs.add(n.map((v) => v.toFixed(3)).join(","));
    }
    assert.ok(dirs.size > 150, `pieces point in ${dirs.size} different directions`);
    for (let t = g.inner[0]; t < g.inner[0] + g.inner[1]; t++) {
      const { n, face } = tri(t);
      assert.ok(n[1] > 0.6, "seen from above: returns light upward");
      assert.ok(face[1] > 0, "faces up into the stone");
    }
    const mid = (cut.levels.table + cut.levels.culet) / 2;
    for (const k of ["crown", "outer", "girdle"] as const) {
      for (let t = g[k][0]; t < g[k][0] + g[k][1]; t++) {
        const { c, face, n } = tri(t);
        assert.ok(face[0] * c[0] + face[1] * (c[1] - mid) + face[2] * c[2] > 0, `${k}: faces outward`);
        if (k === "crown") assert.ok(n[1] > 0, "crown: returns light upward and outward");
      }
    }
    // the pattern repeats eight times round the stone, like the cut itself
    const lean = (t: number) => tri(t).n[1].toFixed(6);
    // a sector of the pavilion is two lower-girdle triangles and a main (two triangles): 16 pieces
    for (let t = 0; t < 16; t++) assert.equal(lean(g.inner[0] + t), lean(g.inner[0] + t + 16 * 3), "same lean three sectors on");
    // light and dark side by side, and only a few pieces strongly tinted
    const level = Array.from({ length: 416 }, (_, t) => Math.max(C![t * 9], C![t * 9 + 1], C![t * 9 + 2]));
    const dark = level.filter((v) => v < 0.5).length / level.length;
    assert.ok(dark > 0.2 && dark < 0.5, `${(dark * 100).toFixed(0)}% of pieces are dimmed`);
    const tinted = Array.from({ length: 416 }, (_, t) => Math.max(C![t * 9], C![t * 9 + 1], C![t * 9 + 2]) - Math.min(C![t * 9], C![t * 9 + 1], C![t * 9 + 2]))
      .filter((v, t) => v / level[t] > 0.3).length / 416;
    assert.ok(tinted > 0.04 && tinted < 0.4, `a minority of pieces carry a clear tint (${(tinted * 100).toFixed(0)}%)`);
    assert.ok(C!.every((v) => v >= 0 && v <= 1));
    assert.deepEqual(brilliantCut(1).fire, cut.fire, "deterministic (RULES 29)");
    const sat = (cols: number[]) => { let s = 0; for (let i = 0; i < cols.length; i += 3) s += Math.max(cols[i], cols[i + 1], cols[i + 2]) - Math.min(cols[i], cols[i + 1], cols[i + 2]); return s; };
    assert.ok(sat(brilliantCut(1, 0.2).fire.colors!) < sat(C!), "less fire means paler tints");
  });
});

describe("material library", () => {
  it("has all seven classes, each with at least one entry", () => {
    assert.deepEqual(Object.keys(MATERIAL_LIBRARY).sort(), ["fabric", "gem", "glass", "matte", "metal", "paper", "plastic"]);
    for (const [k, v] of Object.entries(MATERIAL_LIBRARY)) assert.ok(v.length > 0, k);
  });
  it("numbers are in physical ranges", () => {
    for (const [k, m] of Object.entries(METALS)) {
      assert.ok(m.metalness >= 0.8 && m.metalness <= 1 && m.roughness >= 0 && m.roughness <= 1 && m.env > 0, k);
      assert.match(m.color, /^#[0-9a-f]{6}$/);
    }
    assert.ok(GEM_DEFS.diamond.ior > GEM_DEFS.ruby.ior && GEM_DEFS.ruby.ior > GEM_DEFS.emerald.ior, "diamond bends light most");
    assert.ok(GEM_DEFS.diamond.fire > GEM_DEFS.ruby.fire, "and disperses most");
  });
});
