/**
 * The frame analyser on fixed reference images (PRD-003 R2, PHASES "Phase 6": "unit tests on fixed
 * reference images for each metric"; ADR-010).
 *
 * The references are real studio renders with the masks the review renders (src/studio/play/
 * reference, made by scripts/play-references.mjs). Each carries a person's judgement of what the
 * picture shows. Thresholds were set on the calibration set; the hold-out set was captured after
 * and never used to change one. A few cases are derived from a reference in a fixed, seeded way
 * (a blurred label, added grain) where the studio cannot make the case on its own.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { mulberry32 } from "../../dataviz/rng";
import { decodePng } from "../products/picture/testset/decodePng";
import {
  analyse,
  colour,
  composition,
  constraints,
  downsample,
  edgeLight,
  exposure,
  labelLegibility,
  lightKelvin,
  METRIC_KEYS,
  separation,
  starsFor,
  T,
  technical,
  type Goals,
  type MetricResult,
  type SetupFacts,
  type Shot,
} from "./analyse";
import { BRIEFS } from "./briefs";

const DIR = path.join(process.cwd(), "src/studio/play/reference");
interface Ref {
  name: string;
  set: "calibration" | "holdout";
  mood: string;
  note: string;
  hasLabel: boolean;
  facts: SetupFacts;
  expected: Record<string, string>;
}
const manifest = JSON.parse(readFileSync(path.join(DIR, "manifest.json"), "utf8")) as { refs: Ref[] };
const REFS = manifest.refs;
const ref = (name: string) => {
  const r = REFS.find((x) => x.name === name);
  if (!r) throw new Error(`no reference ${name}`);
  return r;
};

const cache = new Map<string, Shot>();
/** A reference as the analyser receives it. */
function shot(name: string): Shot {
  const hit = cache.get(name);
  if (hit) return hit;
  const img = decodePng(path.join(DIR, `${name}.png`));
  const m = decodePng(path.join(DIR, `${name}.mask.png`));
  const n = img.width * img.height;
  const subject = new Uint8Array(n);
  const label = ref(name).hasLabel ? new Uint8Array(n) : null;
  for (let i = 0; i < n; i++) {
    const v = m.data[i * 4];
    subject[i] = v >= 64 ? 1 : 0;
    if (label) label[i] = v >= 192 ? 1 : 0;
  }
  const s = { w: img.width, h: img.height, rgba: img.data, subject, label };
  cache.set(name, s);
  return s;
}
/** The internal preparation, through the public entry: analyse with one goal and pick the metric. */
const ALL: Goals = {
  exposure: { tone: "balanced", weight: 1 },
  label: { weight: 1 },
  edgeLight: { weight: 1 },
  separation: { weight: 1 },
  composition: { fill: [0.45, 0.9], allowCrop: false, weight: 1 },
  colour: { temperature: "any", background: "any", weight: 1 },
  technical: { focus: "product", weight: 1 },
};
const run = (s: Shot, facts: SetupFacts, goals: Goals = ALL) => analyse(s, goals, facts);
const metric = (name: string, key: string, goals: Goals = ALL, s: Shot = shot(name)): MetricResult => {
  const m = run(s, ref(name).facts, goals).metrics.find((x) => x.key === key);
  assert.ok(m, `${name}: ${key} was scored`);
  return m;
};
const said = (m: MetricResult, re: RegExp) => assert.ok(m.reasons.some((r) => re.test(r)), `${m.key}: expected a reason matching ${re}, got ${JSON.stringify(m.reasons)}`);

/** A copy of a shot with its pixels changed (deterministically). */
function derive(s: Shot, f: (rgba: Uint8ClampedArray) => void): Shot {
  const rgba = new Uint8ClampedArray(s.rgba);
  f(rgba);
  return { ...s, rgba };
}
/** Box blur of radius r, only where `where(i)` (deterministic). */
function blur(s: Shot, r: number, where: (i: number) => boolean): Shot {
  return derive(s, (out) => {
    for (let y = 0; y < s.h; y++)
      for (let x = 0; x < s.w; x++) {
        const i = y * s.w + x;
        if (!where(i)) continue;
        for (let c = 0; c < 3; c++) {
          let sum = 0, n = 0;
          for (let dy = -r; dy <= r; dy++)
            for (let dx = -r; dx <= r; dx++) {
              const xx = Math.min(s.w - 1, Math.max(0, x + dx)), yy = Math.min(s.h - 1, Math.max(0, y + dy));
              sum += s.rgba[(yy * s.w + xx) * 4 + c];
              n++;
            }
          out[i * 4 + c] = sum / n;
        }
      }
  });
}
/** Seeded grain: each channel moved by up to ±amp (uniform), or a normal of sd `amp` when `gauss`. */
function grain(s: Shot, amp: number, seed: number, gauss = false): Shot {
  const rnd = mulberry32(seed);
  const g = () => (gauss ? Math.sqrt(-2 * Math.log(Math.max(1e-9, rnd()))) * Math.cos(2 * Math.PI * rnd()) * amp : (rnd() * 2 - 1) * amp);
  return derive(s, (out) => {
    for (let i = 0; i < s.w * s.h; i++) {
      const d = g();
      for (let c = 0; c < 3; c++) out[i * 4 + c] = s.rgba[i * 4 + c] + d;
    }
  });
}

describe("the reference images", () => {
  it("are real renders with masks, judged by a person, in two sets", () => {
    assert.ok(REFS.length >= 20);
    assert.ok(REFS.filter((r) => r.set === "holdout").length >= 6, "a hold-out set never used for thresholds");
    for (const r of REFS) {
      const s = shot(r.name);
      assert.ok(s.w >= 300 && s.w <= 512 && s.h <= 512, `${r.name}: about 512 px on the long side`);
      assert.ok(s.subject.some((v) => v), `${r.name}: the product is in the mask`);
      assert.ok(Object.keys(r.expected).length >= 1, `${r.name}: judged`);
    }
    // every metric is judged on at least one picture each way, across the set
    const judged = (k: string, v: string) => REFS.some((r) => r.expected[k] === v);
    for (const [k, vs] of Object.entries({ exposure: ["good", "burnt", "dark"], label: ["readable", "soft", "hidden", "none"], edgeLight: ["both", "one", "none"], separation: ["clear", "blends"], composition: ["good", "small", "cut"], warmth: ["warm", "neutral", "cool"], background: ["dark", "light"], focus: ["sharp"] }))
      for (const v of vs) assert.ok(judged(k, v), `${k} = ${v} has a reference`);
  });
});

describe("1. exposure", () => {
  it("passes a well-exposed shot and says so", () => {
    const m = metric("bottle-rembrandt", "exposure");
    assert.ok(m.score >= 90, `${m.score}`);
    said(m, /^Well exposed for a balanced shot/);
    assert.equal(m.tip, null);
  });
  it("finds burnt-out highlights, says how much and where", () => {
    for (const name of ["bottle-burnt", "holdout-watch-burnt"]) {
      const m = metric(name, "exposure");
      assert.ok(m.measured.clipFrac > T.clipAllowed && m.score < 60, `${name}: ${m.score}`);
      said(m, /burnt out on \d+(\.\d)?% of the product, (mostly|spread)/);
      assert.match(m.tip ?? "", /Lower the power|lower the exposure/);
    }
  });
  it("finds a shot too dark for its tone, and judges the same frame by the brief's tone", () => {
    const m = metric("bottle-dark", "exposure");
    assert.ok(m.score < 60, `${m.score}`);
    said(m, /too dark|pure black/);
    // the same frame passes a low-key brief
    const low = metric("bottle-dark", "exposure", { exposure: { tone: "dark", weight: 1 } });
    assert.ok(low.score >= 90, `low-key: ${low.score}`);
  });
});

describe("2. label", () => {
  it("reads a sharp, well-lit label as readable", () => {
    for (const name of ["bottle-rembrandt", "bottle-glass-edge", "watch-catalogue"]) {
      const m = metric(name, "label");
      assert.ok(m.score >= 90, `${name}: ${m.score}`);
      said(m, /sharp and readable/);
    }
  });
  it("finds a soft label (steep angle, f/1.4)", () => {
    const m = metric("bottle-label-soft", "label");
    assert.ok(m.score < 40, `${m.score}`);
    said(m, /soft/);
  });
  it("finds a label blurred on purpose: the same picture with only its label blurred loses its sharpness score", () => {
    const s = shot("bottle-glass-edge");
    const blurred = blur(s, 2, (i) => !!s.label?.[i]);
    const before = metric("bottle-glass-edge", "label");
    const after = metric("bottle-glass-edge", "label", ALL, blurred);
    assert.ok(after.measured.sharp < T.label.sharpLo && after.score < before.score - 30, `${before.score} → ${after.score}`);
    said(after, /soft/);
  });
  it("finds a label turned away", () => {
    const m = metric("bottle-label-hidden", "label");
    assert.equal(m.score, 35);
    said(m, /turned away/);
    assert.match(m.tip ?? "", /Angle around the set/);
  });
  it("is not scored for a product without a label", () => {
    for (const name of ["ring-warm-dark", "ring-macro-cut", "holdout-ring-cool"]) assert.equal(run(shot(name), ref(name).facts).metrics.find((m) => m.key === "label"), undefined, name);
  });
});

describe("3. edge light", () => {
  it("finds edge lines on both sides", () => {
    for (const name of ["bottle-glass-edge", "holdout-bottle-rimlit", "holdout-bottle-glass-edge-daylight"]) {
      const m = metric(name, "edgeLight");
      assert.ok(m.score >= 90, `${name}: ${m.score}`);
      said(m, /Bright edge lines run down both sides/);
    }
  });
  it("names the side without one", () => {
    const m = metric("bottle-one-edge", "edgeLight");
    assert.ok(m.score <= 60, `${m.score}`);
    said(m, /on the right side but not on the left/);
    assert.match(m.tip ?? "", /on the left/);
  });
  it("finds none on a product lit from the front, and says how to get them", () => {
    const m = metric("bottle-no-edge", "edgeLight");
    assert.ok(m.score < 30, `${m.score}`);
    said(m, /No clear edge lines/);
    assert.match(m.tip ?? "", /strip lights behind/);
  });
});

describe("4. separation", () => {
  it("finds a product that sinks into the backdrop, and where", () => {
    for (const name of ["bottle-blends", "bottle-dark"]) {
      const m = metric(name, "separation");
      assert.ok(m.score < 50, `${name}: ${m.score}`);
      said(m, /blends into the backdrop at the/);
      assert.match(m.tip ?? "", /rim light/);
    }
  });
  it("passes a product that stands clear", () => {
    const m = metric("watch-catalogue", "separation");
    assert.ok(m.score >= 90, `${m.score}`);
    said(m, /stands clear of the backdrop/);
  });
});

describe("5. composition", () => {
  it("passes a well-framed shot", () => {
    const m = metric("watch-catalogue", "composition");
    assert.equal(m.score, 100);
    said(m, /^Well framed/);
  });
  it("says how small a small product is against the brief", () => {
    for (const name of ["bottle-small", "holdout-watch-small"]) {
      const m = metric(name, "composition");
      assert.ok(m.measured.size < 0.45 && m.score < 100, name);
      said(m, /fills \d+% of the frame; this brief wants 45% to 90%/);
      assert.match(m.tip ?? "", /closer|longer lens/);
    }
  });
  it("finds a product cut off, and on which side", () => {
    said(metric("bottle-cut", "composition"), /cut off at the top and bottom and left and right/);
    said(metric("ring-macro-cut", "composition"), /cut off at the bottom/);
    // the default hero shot clips the bottle's cap: a real finding, not a tolerance
    said(metric("bottle-rembrandt", "composition"), /cut off at the top/);
    // a brief that allows cropping does not count it
    assert.ok(metric("bottle-rembrandt", "composition", { composition: { fill: [0.45, 1], allowCrop: true, weight: 1 } }).score === 100);
  });
});

describe("6. colour", () => {
  const warm: Goals = { colour: { temperature: "warm", background: "any", weight: 1 } };
  it("judges the light's colour against the brief, from the lights' colour temperature", () => {
    assert.ok(metric("bottle-warm", "colour", warm).score >= 90);
    const cool = metric("bottle-cool", "colour", warm);
    assert.ok(cool.score <= 50, `${cool.score}`);
    said(cool, /The light is cool \(blue\) \(about 9000 K\); this brief wants it warm/);
    assert.match(cool.tip ?? "", /Lower the lights' colour temperature/);
    assert.ok(metric("bottle-rembrandt", "colour", { colour: { temperature: "neutral", background: "any", weight: 1 } }).score === 100);
  });
  it("judges the background's tone from the picture", () => {
    const dark: Goals = { colour: { temperature: "any", background: "dark", weight: 1 } };
    const light: Goals = { colour: { temperature: "any", background: "light", weight: 1 } };
    for (const name of ["bottle-glass-edge", "ring-warm-dark", "holdout-bottle-rimlit"]) assert.equal(metric(name, "colour", dark).score, 100, name);
    for (const name of ["watch-catalogue", "holdout-bottle-clamshell-daylight"]) assert.equal(metric(name, "colour", light).score, 100, name);
    const wrong = metric("watch-catalogue", "colour", dark);
    assert.ok(wrong.score <= 50);
    said(wrong, /The background is too light for this brief \(brightness \d+ of 255; it wants under 50\)/);
  });
  it("averages lights in mireds, weighted by power", () => {
    assert.equal(lightKelvin({ lightsOn: 0, lights: [], product: "bottle", aspect: "4:5" }), null);
    assert.equal(Math.round(lightKelvin({ lightsOn: 2, lights: [{ temp: 4000, intensity: 1 }, { temp: 8000, intensity: 1 }], product: "bottle", aspect: "4:5" })!), 5333);
    // a strong warm key outweighs a faint cool rim
    assert.ok(lightKelvin({ lightsOn: 2, lights: [{ temp: 3000, intensity: 20 }, { temp: 9000, intensity: 1 }], product: "bottle", aspect: "4:5" })! < 3300);
  });
});

describe("7. focus and noise", () => {
  it("passes a sharp product, judged on its printing where it has a label", () => {
    for (const name of ["bottle-rembrandt", "bottle-glass-edge", "watch-catalogue"]) {
      const m = metric(name, "technical");
      assert.ok(m.score >= 90, `${name}: ${m.score}`);
      said(m, /In focus/);
    }
  });
  it("judges a product without a label on its outline, and finds it soft when blurred", () => {
    const sharp = metric("ring-warm-dark", "technical");
    assert.ok(sharp.score >= 90);
    said(sharp, /outline is crisp/);
    const s = shot("ring-warm-dark");
    const soft = metric("ring-warm-dark", "technical", ALL, blur(s, 3, () => true));
    assert.ok(soft.measured.outline > T.focus.sharp && soft.score < sharp.score - 30, `${sharp.score} → ${soft.score}`);
    said(soft, /soft: its outline is blurred/);
  });
  it("finds a soft label at a steep angle", () => {
    const m = metric("bottle-label-soft", "technical");
    assert.ok(m.score < 70, `${m.score}`);
    said(m, /label/);
  });
  it("calls the studio's own grain clean, and finds heavy noise", () => {
    for (const r of REFS) said(metric(r.name, "technical"), /Clean: no visible noise/);
    const noisy = metric("watch-catalogue", "technical", ALL, grain(shot("watch-catalogue"), 12, 7, true));
    assert.ok(noisy.measured.noise > T.noise.allowed, `${noisy.measured.noise}`);
    said(noisy, /noisy/);
  });
});

describe("8. constraints (the brief's rules, from the setup)", () => {
  const c = (facts: Partial<SetupFacts>, rules: Partial<NonNullable<Goals["constraints"]>>) =>
    constraints({ ...ref("bottle-rembrandt").facts, ...facts }, { maxLights: null, product: "any", aspect: null, weight: 1, ...rules });
  it("counts the lights in the reference's own setup", () => {
    const m = c({}, { maxLights: 2 });
    assert.equal(ref("bottle-rembrandt").facts.lightsOn, 3);
    assert.equal(m.score, 70);
    said(m, /^You used 3 lights; this brief allows 2\.$/);
    assert.equal(c({}, { maxLights: 3 }).score, 100);
  });
  it("checks the product and the frame's shape", () => {
    said(c({ product: "watch" }, { product: "bottle" }), /This brief is for the bottle; you shot the watch\./);
    said(c({ product: "picture" }, { product: "ring" }), /you shot your product from a picture/);
    said(c({}, { aspect: "1:1" }), /Framed 4:5; this brief asks for 1:1\./);
    said(c({}, {}), /^Within the brief: 3 lights, 4:5\.$/);
  });
});

describe("every review", () => {
  it("gives every scored metric at least one plain sentence, with no jargon", () => {
    const JARGON = /luma|laplacian|quantile|percentile|mired|NaN|undefined|Infinity|\bnull\b/i;
    for (const r of REFS)
      for (const b of BRIEFS) {
        const rv = analyse(shot(r.name), b.goals, r.facts);
        for (const m of rv.metrics) {
          assert.ok(m.reasons.length >= 1, `${r.name}/${b.id}/${m.key}`);
          for (const s of [...m.reasons, m.tip ?? "Fine."]) {
            assert.ok(/^[A-Z0-9“"]/.test(s) && /[.)]$/.test(s), `${r.name}/${b.id}/${m.key}: "${s}"`);
            assert.ok(!JARGON.test(s), `${r.name}/${b.id}/${m.key}: "${s}"`);
          }
          assert.ok(Number.isInteger(m.score) && m.score >= 0 && m.score <= 100);
        }
        assert.match(rv.summary, /^(Excellent|Strong|Good|Getting there|A start): [1-5] of 5 stars, \d+ of 100\./);
      }
  });
  it("is the same every time for the same picture (deterministic)", () => {
    for (const name of ["bottle-rembrandt", "watch-catalogue", "ring-warm-dark"]) {
      const a = analyse(shot(name), BRIEFS[1].goals, ref(name).facts);
      const b = analyse(shot(name), BRIEFS[1].goals, ref(name).facts);
      assert.deepEqual(a, b);
    }
  });
  it("moves by at most 2 points when the grain changes (the film grain differs on every frame)", () => {
    // Measured in the browser: two captures of the same setup differ by 0.39 levels on average, at
    // most 5, in the analysis copy. Noise of standard deviation 1 here is about twice that.
    for (const r of REFS)
      for (const b of BRIEFS) {
        const base = analyse(shot(r.name), b.goals, r.facts).overall;
        for (const seed of [1, 2, 3]) {
          const moved = analyse(grain(shot(r.name), 1, seed, true), b.goals, r.facts).overall;
          assert.ok(Math.abs(moved - base) <= 2, `${r.name}/${b.id}: ${base} → ${moved} (seed ${seed})`);
        }
      }
  });
  it("still reviews a shot without the product in it, and never gives zero stars", () => {
    const s = shot("bottle-rembrandt");
    const empty = { ...s, subject: new Uint8Array(s.w * s.h), label: s.label ? new Uint8Array(s.w * s.h) : null };
    const rv = analyse(empty, BRIEFS[0].goals, ref("bottle-rembrandt").facts);
    assert.equal(rv.stars, 1);
    for (const m of rv.metrics) said(m, /not in the frame/);
    for (const o of [0, 39, 40, 57, 58, 73, 74, 87, 88, 100]) assert.ok(starsFor(o) >= 1 && starsFor(o) <= 5);
    assert.deepEqual([0, 40, 58, 74, 88].map(starsFor), [1, 2, 3, 4, 5]);
  });
  it("downsamples by area, deterministically", () => {
    const src = new Uint8ClampedArray([0, 0, 0, 255, 100, 100, 100, 255, 200, 200, 200, 255, 100, 100, 100, 255]);
    assert.deepEqual(Array.from(downsample(src, 2, 2, 1, 1)), [100, 100, 100, 255]);
    const big = shot("bottle-rembrandt");
    assert.deepEqual(downsample(big.rgba, big.w, big.h, 205, 256), downsample(big.rgba, big.w, big.h, 205, 256));
  });
});

/**
 * The analyser against the judgements, metric by metric. A disagreement is recorded here with the
 * reason, not hidden: the counts are what ADR-010 and the Phase 6 report give.
 */
describe("agreement with a person's judgement", () => {
  const verdicts: Record<string, (name: string) => string> = {
    exposure: (n) => {
      const m = metric(n, "exposure");
      return m.measured.clipFrac > T.clipAllowed ? "burnt" : m.score < 70 ? "dark" : "good";
    },
    label: (n) => {
      const m = run(shot(n), ref(n).facts).metrics.find((x) => x.key === "label");
      return !m ? "none" : /turned away/.test(m.reasons[0]) ? "hidden" : m.score >= 65 ? "readable" : "soft";
    },
    edgeLight: (n) => {
      const m = metric(n, "edgeLight");
      const l = m.measured.covL >= T.edge.side, r = m.measured.covR >= T.edge.side;
      return l && r ? "both" : l || r ? "one" : "none";
    },
    separation: (n) => (metric(n, "separation").score >= 60 ? "clear" : "blends"),
    composition: (n) => {
      const m = metric(n, "composition");
      return m.measured.cut > 0 ? "cut" : m.measured.size < 0.45 ? "small" : "good";
    },
    warmth: (n) => {
      const k = lightKelvin(ref(n).facts)!;
      return k <= T.colour.warmK ? "warm" : k >= T.colour.coolK ? "cool" : "neutral";
    },
    background: (n) => {
      const b = metric(n, "colour").measured.background;
      return b <= T.colour.darkBg ? "dark" : b >= T.colour.lightBg ? "light" : "mid";
    },
    focus: (n) => (metric(n, "technical").measured.focusScore >= 0.6 ? "sharp" : "soft"),
  };
  /** Known disagreements, each with why. */
  const KNOWN: Record<string, string> = {
    "bottle-rembrandt/separation": "Judged clear; the analyser finds the glass shoulder sinks into the slate (62% of the outline clear). Ambiguous on reflection.",
    "holdout-bottle-clamshell-daylight/label": "Judged readable; the analyser finds the print sharp but washed out by the bright room (contrast 58 of 255, score 59).",
  };
  const tally = (set: Ref["set"]) => {
    const misses: string[] = [];
    let n = 0;
    for (const r of REFS.filter((x) => x.set === set))
      for (const [k, want] of Object.entries(r.expected)) {
        n++;
        const got = verdicts[k](r.name);
        if (got !== want) misses.push(`${r.name}/${k}`);
      }
    return { n, misses };
  };
  it("calibration set: every judgement but the known one", () => {
    const t = tally("calibration");
    assert.deepEqual(t.misses, ["bottle-rembrandt/separation"]);
    assert.equal(t.n, 33);
  });
  it("hold-out set (never used to set a threshold): every judgement but the known one", () => {
    const t = tally("holdout");
    assert.deepEqual(t.misses, ["holdout-bottle-clamshell-daylight/label"]);
    assert.equal(t.n, 13);
    for (const m of t.misses) assert.ok(KNOWN[m]);
  });
  it("covers every metric key", () => {
    const covered = new Set(["exposure", "label", "edgeLight", "separation", "composition", "colour", "technical", "constraints"]);
    assert.deepEqual([...METRIC_KEYS].sort(), [...covered].sort());
  });
});

// the metric functions are exported so each can be tested alone; keep them reachable
void [exposure, labelLegibility, edgeLight, separation, composition, colour, technical];
