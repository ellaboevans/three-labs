/** Quality tiers and Auto quality (ADR-009). Run with `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AutoQuality, buildLadder, rungName, startIndex, tierDprs, TIERS, type Rung } from "./quality";

/**
 * A fake GPU: cost per frame proportional to pixels, with a per-tier base cost (ms at 1×1 px
 * ratio), optional noise. Feeds the controller 60 frames a second for `seconds`.
 */
function simulate(
  ctl: AutoQuality,
  costAt1x: Record<string, number>,
  seconds: number,
  { gpu = true, noise = 0.05, startMs = 0, seed = 1 } = {},
) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let t = startMs;
  const end = startMs + seconds * 1000;
  while (t < end) {
    const r: Rung = ctl.rung;
    const cost = costAt1x[r.tier] * r.dpr * r.dpr * (1 + (rnd() - 0.5) * 2 * noise);
    // On a 60 Hz display a frame takes a whole number of refreshes.
    const interval = Math.max(1, Math.ceil(cost / 16.667)) * 16.667;
    t += interval;
    ctl.sample(t, interval, gpu ? cost : null);
  }
  return t;
}

describe("tiers", () => {
  it("High keeps the old High look: MSAA 4, mirror, bloom and full-resolution glass in Camera view", () => {
    const h = TIERS.high;
    assert.equal(h.msaa, 4);
    assert.equal(h.dprMax, 2);
    assert.deepEqual(h.camera, { transmission: true, transmissionScale: 1, mirror: true, mirrorSize: 512, bloom: true, dof: true, dofBackground: "full" });
    assert.equal(h.shadowMapSize, 1024);
    assert.equal(h.envSize, 256);
  });
  it("each tier is no more expensive than the one above it", () => {
    const order = ["low", "medium", "high", "cinema"] as const;
    for (let i = 1; i < order.length; i++) {
      const a = TIERS[order[i - 1]], b = TIERS[order[i]];
      assert.ok(a.dprMax <= b.dprMax && a.msaa <= b.msaa && a.shadowMapSize <= b.shadowMapSize, `${order[i - 1]} <= ${order[i]}`);
      for (const k of ["transmission", "mirror", "bloom"] as const) assert.ok(!a.camera[k] || b.camera[k], `${k}`);
    }
  });
});

describe("ladder", () => {
  it("on a 2× screen: High 2 → 1.25, Medium 1.5 → 1, Low 1 → 0.75, best first", () => {
    assert.deepEqual(buildLadder("auto", 2).map(rungName), [
      "high@2", "high@1.75", "high@1.5", "high@1.25", "medium@1.5", "medium@1.25", "medium@1", "low@1", "low@0.75",
    ]);
  });
  it("never exceeds the screen's pixel ratio", () => {
    assert.deepEqual(tierDprs("high", 1), [1]);
    assert.ok(buildLadder("auto", 1).every((r) => r.dpr <= 1));
  });
  it("a pinned tier only uses its own rungs; fixed keeps only the top one", () => {
    assert.ok(buildLadder("medium", 2).every((r) => r.tier === "medium"));
    assert.deepEqual(buildLadder("high", 2, true).map(rungName), ["high@2"]);
  });
  it("Cinema has a fixed resolution and is never chosen by Auto", () => {
    assert.deepEqual(buildLadder("cinema", 2).map(rungName), ["cinema@2"]);
    assert.ok(buildLadder("auto", 2).every((r) => r.tier !== "cinema"));
  });
  it("Auto starts at Medium's top resolution", () => {
    const l = buildLadder("auto", 2);
    assert.equal(rungName(l[startIndex(l)]), "medium@1.5");
  });
});

describe("Auto quality", () => {
  // Per-tier GPU cost at 1x for three made-up machines (ms per frame at pixel ratio 1).
  const fast = { high: 2.5, medium: 2, low: 1.5 };   // a discrete GPU: High@2 = 10 ms
  const mid = { high: 6, medium: 4.5, low: 3 };      // High@2 = 24 ms, Medium@1.5 ≈ 10 ms
  const weak = { high: 20, medium: 14, low: 9 };     // even Medium@1 is 14 ms, Low@1 is 9 ms

  for (const [name, costs, expect] of [
    ["a fast GPU climbs to High at 2x", fast, "high@2"],
    ["a mid GPU settles on a rung that fits", mid, null],
    ["a weak GPU drops to a rung that holds 60", weak, null],
  ] as const) {
    it(`${name}, within 3 s, and holds still for 60 s`, () => {
      const ctl = new AutoQuality(buildLadder("auto", 2));
      simulate(ctl, costs, 60);
      const settledAt = ctl.events.length ? ctl.events[ctl.events.length - 1].t : 0;
      if (expect) assert.equal(rungName(ctl.rung), expect);
      const r = ctl.rung;
      const cost = costs[r.tier as keyof typeof costs] * r.dpr * r.dpr;
      assert.ok(cost <= (TIERS[r.tier].targetMs ?? Infinity) * 1.1, `${rungName(r)} costs ${cost.toFixed(1)} ms`);
      assert.ok(settledAt <= 3000, `last change at ${settledAt} ms: ${JSON.stringify(ctl.events)}`);
    });
  }

  it("does not flip-flop when the cost sits right at the edge", () => {
    // Medium@1.5 costs exactly 16.7 ms ± 10 %: on the boundary of stepping down.
    const ctl = new AutoQuality(buildLadder("auto", 2));
    simulate(ctl, { high: 9, medium: 16.67 / 2.25, low: 4 }, 60, { noise: 0.1 });
    // At most one probe that fails, then it stays put.
    assert.ok(ctl.events.length <= 4, JSON.stringify(ctl.events));
    const changesAfter5s = ctl.events.filter((e) => e.t > 5000).length;
    assert.ok(changesAfter5s <= 1, JSON.stringify(ctl.events));
  });

  it("without GPU timing it only steps down (it cannot see headroom on a 60 Hz display)", () => {
    const ctl = new AutoQuality(buildLadder("auto", 2));
    simulate(ctl, fast, 30, { gpu: false });
    assert.equal(rungName(ctl.rung), "medium@1.5");
    assert.equal(ctl.events.length, 0);
    const slow = new AutoQuality(buildLadder("auto", 2));
    simulate(slow, weak, 30, { gpu: false });
    assert.ok(slow.events.length > 0 && slow.events.every((e) => e.to !== "high@2"));
  });

  it("still measures a very slow machine (4 frames a second) and steps it down", () => {
    const ctl = new AutoQuality(buildLadder("auto", 2));
    let t = 0;
    for (let i = 0; i < 60; i++) {
      t += 250;
      ctl.sample(t, 250, null);
    }
    assert.ok(ctl.events.length > 0, "it decided");
    assert.equal(ctl.rung.tier, "low");
  });

  it("stops calibrating after 6 s even if it never decided", () => {
    const ctl = new AutoQuality(buildLadder("auto", 2));
    let t = 0;
    for (let i = 0; i < 40; i++) {
      t += 400; // 400 ms frames but only 1 per window of the minimum sample count: never decides
      ctl.sample(t, i % 3 === 0 ? 5000 : 400, null);
    }
    assert.equal(ctl.calibrating, false);
  });

  it("ignores pauses: idle gaps between frames do not count as slow frames", () => {
    const ctl = new AutoQuality(buildLadder("auto", 2));
    let t = 0;
    for (let i = 0; i < 400; i++) {
      t += i % 20 === 0 ? 2000 : 16.7; // a 2 s idle gap every 20 frames
      ctl.sample(t, i % 20 === 0 ? 2000 : 16.7, null);
    }
    assert.equal(ctl.events.length, 0);
  });

  it("a context change (Studio to Camera view) re-measures, and can step down", () => {
    const ctl = new AutoQuality(buildLadder("auto", 2));
    let t = simulate(ctl, mid, 10);
    const before = ctl.rung;
    ctl.setContext(t, "camera");
    t = simulate(ctl, { high: 14, medium: 10, low: 6 }, 10, { startMs: t });
    const after = ctl.rung;
    assert.ok(ctl.ladder.indexOf(after) >= ctl.ladder.indexOf(before), `${rungName(before)} -> ${rungName(after)}`);
  });

  it("Cinema never adapts", () => {
    const ctl = new AutoQuality(buildLadder("cinema", 2), 0);
    simulate(ctl, weak, 10);
    assert.equal(ctl.events.length, 0);
  });
});
