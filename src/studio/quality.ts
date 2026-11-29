/**
 * Quality tiers and Auto quality (ADR-009, PRD-002 R3–R5, SPEC §10).
 *
 * Plain logic, no React, three.js or DOM, so it is unit-tested (quality.test.ts).
 *
 * A tier fixes which costly effects exist and the range of resolutions allowed. Within that
 * range the resolution adapts to frame cost. Auto walks one ladder of (tier, pixel ratio)
 * rungs: resolution first, then effects (a lower tier), with hysteresis so it settles.
 */

export type Tier = "low" | "medium" | "high" | "cinema";
export type QualitySetting = Tier | "auto";
export const TIERS_ORDER: Tier[] = ["low", "medium", "high", "cinema"];
export const QUALITY_SETTINGS: QualitySetting[] = ["auto", "low", "medium", "high", "cinema"];

export interface TierSpec {
  label: string;
  /** Frame-time target in ms; null for Cinema (no target). */
  targetMs: number | null;
  /** Highest pixel ratio (capped by the screen's). */
  dprMax: number;
  /** Lowest pixel ratio adaptive resolution may use. Equal to dprMax means fixed. */
  dprMin: number;
  /** MSAA samples in the post-processing buffers. */
  msaa: number;
  /**
   * Effects that only ever run in Camera view (RULES 21). Studio view never pays for any of
   * them at any tier: glass uses a cheaper see-through material, the turntable top is plain,
   * and there is no depth of field or bloom.
   */
  camera: {
    transmission: boolean;
    transmissionScale: number;
    mirror: boolean;
    mirrorSize: number;
    bloom: boolean;
    dof: boolean;
    /**
     * Depth of field's final blur pass for what is behind the focus: at the picture's resolution
     * as the effect library draws it ("full"), or at the blur's own half resolution ("half"), which
     * is cheaper and a little softer on small bright highlights (`dof.ts`).
     */
    dofBackground: "full" | "half";
  };
  shadowMapSize: number;
  /** Reflection map (PMREM) cube size when settled. */
  envSize: number;
}

/**
 * High is the studio exactly as it looked before tiers existed (Quality "High"), except that the
 * heavy effects now run in Camera view only. Medium and Low are new and cheaper; Cinema is High
 * with a larger shadow map and mirror and no resolution adaptation.
 */
export const TIERS: Record<Tier, TierSpec> = {
  low: {
    label: "Low",
    targetMs: 1000 / 30,
    dprMax: 1,
    dprMin: 0.75,
    msaa: 0,
    camera: { transmission: false, transmissionScale: 0.5, mirror: false, mirrorSize: 256, bloom: false, dof: true, dofBackground: "half" },
    shadowMapSize: 512,
    envSize: 128,
  },
  medium: {
    label: "Medium",
    targetMs: 1000 / 60,
    dprMax: 1.5,
    dprMin: 1,
    msaa: 0,
    camera: { transmission: true, transmissionScale: 0.5, mirror: false, mirrorSize: 256, bloom: false, dof: true, dofBackground: "half" },
    shadowMapSize: 1024,
    envSize: 256,
  },
  high: {
    label: "High",
    targetMs: 1000 / 60,
    dprMax: 2,
    dprMin: 1.25,
    msaa: 4,
    camera: { transmission: true, transmissionScale: 1, mirror: true, mirrorSize: 512, bloom: true, dof: true, dofBackground: "full" },
    shadowMapSize: 1024,
    envSize: 256,
  },
  cinema: {
    label: "Cinema",
    targetMs: null,
    dprMax: 3,
    dprMin: 3,
    msaa: 4,
    camera: { transmission: true, transmissionScale: 1, mirror: true, mirrorSize: 1024, bloom: true, dof: true, dofBackground: "full" },
    shadowMapSize: 2048,
    envSize: 256,
  },
};

/** Reflection-map size while a light is being dragged or changed in quick succession (ADR-002 §3). */
export const ENV_SIZE_INTERACTIVE = 64;

export interface Rung {
  tier: Tier;
  dpr: number;
}
export const rungName = (r: Rung) => `${r.tier}@${Math.round(r.dpr * 100) / 100}`;

const DPR_STEP = 0.25;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Pixel ratios a tier allows on this screen, highest first. */
export function tierDprs(tier: Tier, deviceDpr: number): number[] {
  const spec = TIERS[tier];
  const max = round2(Math.max(0.5, Math.min(spec.dprMax, deviceDpr)));
  const min = round2(Math.min(max, spec.dprMin));
  const out: number[] = [max];
  for (let d = round2(Math.ceil(max / DPR_STEP) * DPR_STEP - DPR_STEP); d >= min - 1e-9; d = round2(d - DPR_STEP)) {
    if (d < max - 1e-9) out.push(d);
  }
  if (out[out.length - 1] > min + 1e-9) out.push(min);
  return out;
}

/**
 * The rungs Auto (or a pinned tier) may use, best first. Auto spans High, Medium and Low;
 * Cinema is never chosen automatically. `fixed` keeps only each tier's top resolution.
 */
export function buildLadder(setting: QualitySetting, deviceDpr: number, fixed = false): Rung[] {
  const tiers: Tier[] = setting === "auto" ? ["high", "medium", "low"] : [setting];
  const rungs: Rung[] = [];
  for (const t of tiers) {
    const dprs = tierDprs(t, deviceDpr);
    for (const dpr of fixed || t === "cinema" ? dprs.slice(0, 1) : dprs) rungs.push({ tier: t, dpr });
  }
  return rungs;
}

/** Where Auto starts before it has measured anything: Medium at its top resolution. */
export function startIndex(ladder: Rung[]): number {
  const i = ladder.findIndex((r) => r.tier === "medium");
  return i >= 0 ? i : 0;
}

export interface AutoEvent {
  /** ms since the controller started */
  t: number;
  from: string;
  to: string;
  reason: string;
  /** median cost of the window that caused it, ms */
  costMs: number;
  /** "gpu" when the cost came from GPU timer queries, "interval" from frame intervals */
  source: "gpu" | "interval";
}

export interface AutoOptions {
  /** ignore samples this long after start (shader compiles, first uploads) */
  startGraceMs: number;
  /** ignore samples this long after any change of rung or context */
  changeGraceMs: number;
  /** evaluation window */
  windowMs: number;
  minSamples: number;
  /**
   * Frames further apart than this are not continuous rendering (idle, on-demand gaps). Long, so a
   * very slow machine (a few frames a second) is still measured rather than mistaken for idle.
   */
  gapMs: number;
  /** stop calibrating (and stop asking for frames) after this long, decided or not */
  calibrateTimeoutMs: number;
  /** step down when the window's median cost exceeds target × this */
  downAt: number;
  /** while calibrating, step up only to a rung predicted to cost under target × this */
  upAt: number;
  /** after calibration, step up only with this much more headroom, so marginal noise cannot move it */
  upAtSettled: number;
  /** how long after start or a context change counts as calibrating */
  calibrateMs: number;
  /** consecutive good windows required before stepping up */
  upWindows: number;
  /** a step down this soon after a step up marks that upper rung as too much, for this context */
  probeFailMs: number;
}

export const AUTO_DEFAULTS: AutoOptions = {
  startGraceMs: 1000,
  changeGraceMs: 600,
  windowMs: 500,
  minSamples: 12,
  gapMs: 1000,
  calibrateTimeoutMs: 6000,
  downAt: 1.1,
  upAt: 0.8,
  upAtSettled: 0.6,
  calibrateMs: 3000,
  upWindows: 2,
  probeFailMs: 4000,
};

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const n = s.length;
  return n === 0 ? 0 : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const pixels = (r: Rung) => r.dpr * r.dpr;

/**
 * Chooses a rung from measured frame cost.
 *
 * Cost is GPU time per frame when the browser has timer queries (it then knows how much
 * headroom there is and predicts the right rung directly); otherwise the interval between
 * frames, which on a 60 Hz display cannot show headroom, so it only ever steps down.
 *
 * Prediction assumes cost scales with pixel count (the studio is GPU-bound per pixel on the
 * hardware measured in Phase 0) and that a lower tier is no more expensive at the same size.
 */
export class AutoQuality {
  readonly ladder: Rung[];
  index: number;
  readonly events: AutoEvent[] = [];
  private readonly o: AutoOptions;
  private t0 = -1;
  private graceUntil = 0;
  private window: number[] = [];
  private windowStart = -1;
  private sources = { gpu: 0, interval: 0 };
  private lastFrame = -1;
  private goodWindows = 0;
  private lastUp: { t: number; index: number } | null = null;
  private context = "default";
  private contextSince = 0;
  /** For each context, the best rung index known to be too much (cannot go at or above it). */
  private ceilings = new Map<string, number>();
  /** True until the first full decision after start or a context change. */
  calibrating = true;

  constructor(ladder: Rung[], start = startIndex(ladder), options: Partial<AutoOptions> = {}) {
    if (ladder.length === 0) throw new Error("empty ladder");
    this.ladder = ladder;
    this.index = Math.min(Math.max(0, start), ladder.length - 1);
    this.o = { ...AUTO_DEFAULTS, ...options };
  }

  get rung(): Rung {
    return this.ladder[this.index];
  }

  /** The scene's cost profile changed (for example Studio view to Camera view). Re-measure. */
  setContext(now: number, context: string) {
    if (context === this.context) return;
    this.context = context;
    this.contextSince = now;
    this.resetWindow();
    this.graceUntil = now + this.o.changeGraceMs;
    this.goodWindows = 0;
    this.lastUp = null;
    this.calibrating = true;
  }

  private resetWindow() {
    this.window = [];
    this.windowStart = -1;
    this.sources = { gpu: 0, interval: 0 };
  }

  private move(now: number, to: number, reason: string, cost: number, source: "gpu" | "interval") {
    const from = this.index;
    if (to === from) return;
    if (to < from) this.lastUp = { t: now, index: to };
    else if (this.lastUp && now - this.lastUp.t < this.o.probeFailMs && this.lastUp.index === from) {
      // The rung we just stepped up to could not hold: never try it again in this context.
      this.ceilings.set(this.context, from);
      this.lastUp = null;
    }
    this.index = to;
    this.events.push({
      t: Math.round(now - this.t0),
      from: rungName(this.ladder[from]),
      to: rungName(this.ladder[to]),
      reason,
      costMs: Math.round(cost * 100) / 100,
      source,
    });
    this.graceUntil = now + this.o.changeGraceMs;
    this.goodWindows = 0;
    this.resetWindow();
  }

  /**
   * One rendered frame. `intervalMs` is the time since the previous rendered frame; `gpuMs`
   * the frame's GPU time if known (it may arrive a few frames late; pass it when it does).
   * Returns true if the rung changed.
   */
  sample(now: number, intervalMs: number, gpuMs: number | null): boolean {
    if (this.t0 < 0) {
      this.t0 = now;
      this.contextSince = now;
      this.graceUntil = now + this.o.startGraceMs;
    }
    const continuous = this.lastFrame >= 0 && now - this.lastFrame <= this.o.gapMs && intervalMs <= this.o.gapMs;
    this.lastFrame = now;
    if (this.calibrating && now - this.contextSince > this.o.calibrateTimeoutMs) this.calibrating = false;
    if (!continuous) {
      // Rendering paused (on-demand idle) or stalled: a window must be made of consecutive frames.
      this.resetWindow();
      return false;
    }
    if (now < this.graceUntil) return false;

    const useGpu = gpuMs !== null && Number.isFinite(gpuMs) && gpuMs > 0;
    const cost = useGpu ? gpuMs : intervalMs;
    if (this.windowStart < 0) this.windowStart = now;
    this.window.push(cost);
    this.sources[useGpu ? "gpu" : "interval"]++;
    if (now - this.windowStart < this.o.windowMs || this.window.length < this.o.minSamples) return false;

    const m = median(this.window);
    const source: "gpu" | "interval" = this.sources.gpu >= this.sources.interval ? "gpu" : "interval";
    this.resetWindow();
    const cur = this.rung;
    const target = targetFor(cur.tier);
    if (target === null) {
      this.calibrating = false;
      return false;
    }

    if (m > target * this.o.downAt) {
      // Too slow: jump straight to the best rung predicted to fit, at least one step.
      let to = this.index + 1;
      for (let j = this.index + 1; j < this.ladder.length; j++) {
        to = j;
        const t = targetFor(this.ladder[j].tier) ?? target;
        if (m * (pixels(this.ladder[j]) / pixels(cur)) <= t * 0.9) break;
      }
      if (to >= this.ladder.length) to = this.ladder.length - 1;
      this.calibrating = false;
      if (to !== this.index) {
        this.move(now, to, `median ${m.toFixed(1)} ms over ${target.toFixed(1)} ms`, m, source);
        return true;
      }
      return false;
    }

    // Fast enough. With GPU time we know the headroom and may step up, straight to the best rung
    // predicted to fit. Once calibrated, only a large margin moves it, so noise cannot.
    this.calibrating = false;
    if (source !== "gpu" || this.index === 0) return false;
    const settled = now - this.contextSince > this.o.calibrateMs;
    const margin = settled ? this.o.upAtSettled : this.o.upAt;
    const ceiling = this.ceilings.get(this.context) ?? -1;
    let best = -1;
    let predictedBest = 0;
    for (let j = this.index - 1; j > ceiling; j--) {
      const r = this.ladder[j];
      // A higher tier adds effects whose cost the pixel ratio cannot predict, so it needs more room.
      const tierPenalty = r.tier === cur.tier ? 1 : 1.6;
      const predicted = m * (pixels(r) / pixels(cur)) * tierPenalty;
      if (predicted <= (targetFor(r.tier) ?? target) * margin) {
        best = j;
        predictedBest = predicted;
      }
    }
    if (best < 0) {
      this.goodWindows = 0;
      return false;
    }
    this.goodWindows++;
    if (this.goodWindows < this.o.upWindows) return false;
    const r = this.ladder[best];
    this.move(now, best, `median ${m.toFixed(1)} ms, ${r.tier} at ${r.dpr}x predicted ${predictedBest.toFixed(1)} ms`, m, source);
    return true;
  }
}

function targetFor(tier: Tier): number | null {
  return TIERS[tier].targetMs;
}
