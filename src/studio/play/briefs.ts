/**
 * Briefs (PRD-003 "A brief", R1; ADR-010): optional invitations, never requirements (RULES 8).
 * Each lives as a JSON file in ./briefs and is read strictly here. Plain data, unit-tested.
 *
 * What a brief cannot do, by construction (the validator refuses the fields): set a time limit,
 * lock or unlock anything, change the mood (RULES 9), hide the flag (RULES 4), or change the
 * setup beyond putting its product on the turntable. Any brief can be started at any time, in any
 * order; the tutorial is not a gate.
 */
import type { StudioDoc } from "../doc";
import { MOODS } from "../mood";
import type { BackgroundTone, Goals, SetupFacts, Temperature, Tone } from "./analyse";
import catalogue from "./briefs/catalogue.json";
import firstLight from "./briefs/first-light.json";
import glassEdge from "./briefs/glass-edge.json";
import warmGold from "./briefs/warm-gold.json";

export const BRIEF_PRODUCTS = ["bottle", "watch", "ring", "any"] as const;
export type BriefProduct = (typeof BRIEF_PRODUCTS)[number];

/** The tutorial's steps, each recognised from what the player does (`tutorial.ts`). */
export const STEP_EVENTS = ["preset-changed", "light-moved", "camera-view", "shot-changed", "captured"] as const;
export type StepEvent = (typeof STEP_EVENTS)[number];

export interface Brief {
  id: string;
  kind: "tutorial" | "brief";
  /** Position in the list. */
  order: number;
  title: string;
  /** Who is asking. Always fictional (RULES 10). */
  client: string;
  /** The ask, in the client's words. */
  ask: string;
  /** The product it is written for; "any" takes whatever is on the turntable, including the player's own. */
  product: BriefProduct;
  goals: Goals;
  hints: string[];
  /** Tutorial only. */
  steps: { when: StepEvent; text: string }[];
}

export type BriefParse = { ok: true; brief: Brief } | { ok: false; error: string };

class Invalid extends Error {}
const fail = (m: string): never => {
  throw new Invalid(m);
};
const obj = (v: unknown, at: string) => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(`${at} is not an object`));
const str = (v: unknown, at: string, max: number) => (typeof v === "string" && v.trim().length > 0 && v.length <= max ? v : fail(`${at} must be text of up to ${max} characters`));
const num = (v: unknown, at: string, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : fail(`${at} must be a number from ${lo} to ${hi}`));
const oneOf = <T extends string>(v: unknown, at: string, options: readonly T[]): T => (typeof v === "string" && (options as readonly string[]).includes(v) ? (v as T) : fail(`${at} must be one of ${options.join(", ")}`));
const only = (o: Record<string, unknown>, at: string, keys: string[]) => {
  for (const k of Object.keys(o)) if (!keys.includes(k)) fail(`${at} has a field a brief cannot have (${k})`);
};
const weight = (o: Record<string, unknown>, at: string) => num(o.weight, `${at}.weight`, 0, 5);

/** Reads one brief. Unknown fields anywhere are refused, so a time limit or an unlock cannot slip in. */
export function parseBrief(raw: unknown): BriefParse {
  try {
    const b = obj(raw, "the brief");
    only(b, "the brief", ["id", "kind", "order", "title", "client", "ask", "product", "goals", "hints", "steps"]);
    const id = typeof b.id === "string" && /^[a-z0-9-]{2,40}$/.test(b.id) ? b.id : fail("id must be 2 to 40 lowercase letters, digits or dashes");
    const kind = oneOf(b.kind, "kind", ["tutorial", "brief"] as const);
    const product = oneOf(b.product, "product", BRIEF_PRODUCTS);
    const g = obj(b.goals, "goals");
    only(g, "goals", ["exposure", "label", "edgeLight", "separation", "composition", "colour", "technical", "constraints"]);
    const goals: Goals = {};
    if (g.exposure !== undefined) {
      const e = obj(g.exposure, "goals.exposure");
      only(e, "goals.exposure", ["tone", "weight"]);
      goals.exposure = { tone: oneOf<Tone>(e.tone, "goals.exposure.tone", ["dark", "balanced", "bright"]), weight: weight(e, "goals.exposure") };
    }
    for (const k of ["label", "edgeLight", "separation"] as const) {
      if (g[k] === undefined) continue;
      const e = obj(g[k], `goals.${k}`);
      only(e, `goals.${k}`, ["weight"]);
      goals[k] = { weight: weight(e, `goals.${k}`) };
    }
    if (g.composition !== undefined) {
      const e = obj(g.composition, "goals.composition");
      only(e, "goals.composition", ["fill", "allowCrop", "weight"]);
      const f = Array.isArray(e.fill) && e.fill.length === 2 ? e.fill : fail("goals.composition.fill must be [from, to]");
      const lo = num(f[0], "goals.composition.fill[0]", 0.05, 1), hi = num(f[1], "goals.composition.fill[1]", 0.05, 1);
      if (lo >= hi) fail("goals.composition.fill must run from smaller to larger");
      goals.composition = { fill: [lo, hi], allowCrop: typeof e.allowCrop === "boolean" ? e.allowCrop : fail("goals.composition.allowCrop must be true or false"), weight: weight(e, "goals.composition") };
    }
    if (g.colour !== undefined) {
      const e = obj(g.colour, "goals.colour");
      only(e, "goals.colour", ["temperature", "background", "weight"]);
      goals.colour = {
        temperature: oneOf<Temperature>(e.temperature, "goals.colour.temperature", ["warm", "neutral", "cool", "any"]),
        background: oneOf<BackgroundTone>(e.background, "goals.colour.background", ["dark", "light", "any"]),
        weight: weight(e, "goals.colour"),
      };
    }
    if (g.technical !== undefined) {
      const e = obj(g.technical, "goals.technical");
      only(e, "goals.technical", ["focus", "weight"]);
      goals.technical = { focus: oneOf(e.focus, "goals.technical.focus", ["label", "product"] as const), weight: weight(e, "goals.technical") };
    }
    if (g.constraints !== undefined) {
      const e = obj(g.constraints, "goals.constraints");
      only(e, "goals.constraints", ["maxLights", "aspect", "weight"]);
      goals.constraints = {
        maxLights: e.maxLights === null ? null : num(e.maxLights, "goals.constraints.maxLights", 1, 3),
        aspect: e.aspect === null ? null : oneOf(e.aspect, "goals.constraints.aspect", ["1:1", "4:5", "3:2", "16:9"] as const),
        product,
        weight: weight(e, "goals.constraints"),
      };
    }
    const scored = Object.values(goals).filter((x) => x && x.weight > 0).length;
    if (scored === 0) fail("goals must score at least one thing");
    const hints = Array.isArray(b.hints) && b.hints.length <= 6 ? b.hints.map((h, i) => str(h, `hints[${i}]`, 200)) : fail("hints must be a list of up to 6");
    let steps: Brief["steps"] = [];
    if (kind === "tutorial") {
      const s = Array.isArray(b.steps) && b.steps.length >= 1 && b.steps.length <= 8 ? b.steps : fail("a tutorial needs 1 to 8 steps");
      steps = s.map((x, i) => {
        const o = obj(x, `steps[${i}]`);
        only(o, `steps[${i}]`, ["when", "text"]);
        return { when: oneOf(o.when, `steps[${i}].when`, STEP_EVENTS), text: str(o.text, `steps[${i}].text`, 160) };
      });
    } else if (b.steps !== undefined) fail("only a tutorial has steps");
    const brief: Brief = {
      id,
      kind,
      order: num(b.order, "order", 0, 99),
      title: str(b.title, "title", 40),
      client: str(b.client, "client", 60),
      ask: str(b.ask, "ask", 280),
      product,
      goals,
      hints,
      steps,
    };
    return { ok: true, brief };
  } catch (e) {
    return { ok: false, error: e instanceof Invalid ? e.message : "the brief could not be read" };
  }
}

/** Every authored brief, as written in ./briefs. */
export const BRIEF_FILES: unknown[] = [firstLight, glassEdge, catalogue, warmGold];

/** The valid briefs, in order, and anything that failed to read (the tests require none). */
export function loadBriefs(raws: unknown[] = BRIEF_FILES): { briefs: Brief[]; errors: string[] } {
  const briefs: Brief[] = [];
  const errors: string[] = [];
  for (const r of raws) {
    const p = parseBrief(r);
    if (p.ok) briefs.push(p.brief);
    else errors.push(`${(r as { id?: string })?.id ?? "?"}: ${p.error}`);
  }
  briefs.sort((a, b) => a.order - b.order);
  return { briefs, errors };
}

export const BRIEFS: Brief[] = loadBriefs().briefs;
export const briefById = (id: string | null | undefined): Brief | null => BRIEFS.find((b) => b.id === id) ?? null;

/** Briefs never mention a mood: either room will do (RULES 9). Exported for the tests. */
export const MOOD_WORDS: readonly string[] = MOODS;

/** What the analyser needs to know from the scene document: lights in use, their colour, product, frame. */
export function setupFacts(doc: StudioDoc): SetupFacts {
  const on = (["key", "fill", "rim"] as const).map((id) => doc.lights[id]).filter((l) => l.on && l.intensity > 0);
  return { lightsOn: on.length, lights: on.map((l) => ({ temp: Math.round(l.temp), intensity: l.intensity })), product: doc.subject.id, aspect: doc.camera.aspect };
}
