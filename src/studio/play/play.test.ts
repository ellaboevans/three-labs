/**
 * The game layer's rules (PRD-003, PHASES "Phase 6"): briefs as data that cannot lock, time or
 * gate anything; the tutorial's steps; progress that only records; Journal records checked on read.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { defaultDoc, reduce, type StudioDoc } from "../doc";
import { BRIEF_FILES, BRIEFS, loadBriefs, parseBrief, setupFacts, STEP_EVENTS } from "./briefs";
import { analyse, constraints } from "./analyse";
import { advance, finished, startTutorial } from "./tutorial";
import { emptyProgress, loadProgress, PLAY_KEY, recordAttempt, saveProgress, validateProgress } from "./progress";
import { exportName, JOURNAL_LIMITS, productKeys, scoreFromReview, toRecord, validateEntry, type JournalEntry } from "./journal";

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const raw = (id: string) => clone(BRIEF_FILES.find((b) => (b as { id: string }).id === id)) as Record<string, unknown>;

describe("briefs", () => {
  it("every authored brief reads cleanly: a tutorial and at least three briefs", () => {
    const { briefs, errors } = loadBriefs();
    assert.deepEqual(errors, []);
    assert.equal(briefs.filter((b) => b.kind === "tutorial").length, 1);
    assert.ok(briefs.filter((b) => b.kind === "brief").length >= 3);
    assert.equal(new Set(briefs.map((b) => b.id)).size, briefs.length, "ids are distinct");
    assert.deepEqual(briefs.map((b) => b.order), [...briefs.map((b) => b.order)].sort((a, b) => a - b));
    for (const b of briefs) assert.ok(Object.values(b.goals).some((g) => g && g.weight > 0), `${b.id} scores something`);
  });

  it("cannot carry a time limit, an unlock, a mood, the flag or a setup change: unknown fields are refused", () => {
    for (const [field, value] of [["timeLimit", 120], ["unlocks", ["octa"]], ["locked", true], ["mood", "daylight"], ["identity", { flag: { visible: false } }], ["setup", { backdrop: "#000000" }], ["reward", 50]] as const) {
      const b = raw("glass-edge");
      b[field] = value;
      const r = parseBrief(b);
      assert.equal(r.ok, false, field);
      assert.ok(!r.ok && r.error.includes(field), `${field}: ${!r.ok && r.error}`);
    }
    const g = raw("glass-edge");
    (g.goals as Record<string, unknown>).time = { weight: 1 };
    assert.equal(parseBrief(g).ok, false, "no time goal either");
  });

  it("refuses broken briefs with a reason", () => {
    const cases: [string, (b: Record<string, unknown>) => void][] = [
      ["bad id", (b) => (b.id = "Glass Edge!")],
      ["unknown product", (b) => (b.product = "shoe")],
      ["steps on a brief", (b) => (b.steps = [{ when: "captured", text: "x" }])],
      ["weight out of range", (b) => ((b.goals as Record<string, { weight: number }>).edgeLight.weight = 9)],
      ["nothing scored", (b) => (b.goals = { edgeLight: { weight: 0 } })],
      ["fill backwards", (b) => ((b.goals as Record<string, { fill: number[] }>).composition.fill = [0.9, 0.4])],
      ["unknown tone", (b) => ((b.goals as Record<string, { tone: string }>).exposure.tone = "moody")],
      ["too many lights allowed", (b) => ((b.goals as Record<string, { maxLights: number }>).constraints.maxLights = 7)],
      ["a long ask", (b) => (b.ask = "x".repeat(400))],
      ["not an object", () => undefined],
    ];
    for (const [what, f] of cases) {
      const b = raw("glass-edge");
      f(b);
      const r = parseBrief(what === "not an object" ? "glass edge" : b);
      assert.equal(r.ok, false, what);
      assert.ok(!r.ok && r.error.length > 5, what);
    }
    const t = raw("first-light");
    (t.steps as { when: string }[])[0].when = "dance";
    assert.equal(parseBrief(t).ok, false, "unknown step");
  });

  it("the tutorial teaches every control a shoot needs, in five steps", () => {
    const t = BRIEFS.find((b) => b.kind === "tutorial")!;
    assert.deepEqual(t.steps.map((s) => s.when), [...STEP_EVENTS]);
    assert.equal(t.product, "any", "it works with whatever is on the turntable");
  });

  it("a brief's product is checked by its constraints when it has any", () => {
    const glass = BRIEFS.find((b) => b.id === "glass-edge")!;
    assert.equal(glass.goals.constraints?.product, "bottle");
    // No light limit: measured on the live studio (2026-11-29), no two-light layout both lights the label and
    // draws both edge lines, so a limit of two made the brief score higher when its rule was broken (ADR-010).
    assert.equal(glass.goals.constraints?.maxLights, null);
  });

  it("the Glass edge brief is met by its own setup: three lights are within it", () => {
    const glass = BRIEFS.find((b) => b.id === "glass-edge")!;
    const d = reduce(defaultDoc(), { type: "applyPreset", key: "stripedge" });
    assert.equal(setupFacts(d).lightsOn, 3);
    const m = constraints(setupFacts(d), glass.goals.constraints!);
    assert.equal(m.score, 100);
    assert.equal(m.tip, null);
  });

  it("setup facts come from the document: lights on, their colour and power, product, frame", () => {
    const d = reduce(defaultDoc(), { type: "setLight", id: "rim", patch: { on: false } });
    assert.deepEqual(setupFacts(d), { lightsOn: 2, lights: [{ temp: 5400, intensity: 13 }, { temp: 6000, intensity: 3 }], product: "bottle", aspect: "4:5" });
    const zero = reduce(d, { type: "setLight", id: "fill", patch: { intensity: 0 } });
    assert.equal(setupFacts(zero).lightsOn, 1, "a light at zero power does not count");
  });
});

describe("the tutorial", () => {
  const order = [...STEP_EVENTS];
  it("recognises each step from what the player does, in any order", () => {
    let d = defaultDoc();
    let t = startTutorial(d);
    assert.deepEqual(t.done, []);
    d = reduce(d, { type: "setMode", mode: "camera" });
    t = advance(t, { cmd: { type: "setMode", mode: "camera" }, doc: d }, order);
    assert.deepEqual(t.done, ["camera-view"]);
    // re-applying the preset already in use is not "another" one
    t = advance(t, { cmd: { type: "applyPreset", key: "rembrandt" }, doc: d }, order);
    assert.deepEqual(t.done, ["camera-view"]);
    d = reduce(d, { type: "applyPreset", key: "butterfly" });
    t = advance(t, { cmd: { type: "applyPreset", key: "butterfly" }, doc: d }, order);
    d = reduce(d, { type: "moveLight", id: "key", x: -3, z: 2 });
    t = advance(t, { cmd: { type: "moveLight", id: "key", x: -3, z: 2 }, doc: d }, order);
    d = reduce(d, { type: "goShot", shot: "front" });
    t = advance(t, { cmd: { type: "goShot", shot: "front" }, doc: d }, order);
    assert.equal(finished(t, order), false);
    t = advance(t, { captured: true, doc: d }, order);
    assert.deepEqual(t.done, order);
    assert.equal(finished(t, order), true);
  });
  it("starting in Camera view counts that step; a preset's own light moves do not count as moving a light", () => {
    const d = reduce(defaultDoc(), { type: "setMode", mode: "camera" });
    assert.deepEqual(startTutorial(d).done, ["camera-view"]);
    const t = advance(startTutorial(defaultDoc()), { cmd: { type: "applyPreset", key: "highkey" }, doc: reduce(defaultDoc(), { type: "applyPreset", key: "highkey" }) }, order);
    assert.ok(!t.done.includes("light-moved"));
  });
});

describe("progress", () => {
  const review = (overall: number) => ({ overall, stars: overall >= 88 ? 5 : overall >= 74 ? 4 : 3 } as const);
  it("keeps the best score and counts every try; it records, it never locks", () => {
    let p = emptyProgress();
    p = recordAttempt(p, "glass-edge", review(62));
    p = recordAttempt(p, "glass-edge", review(80));
    p = recordAttempt(p, "glass-edge", review(70));
    assert.deepEqual(p.briefs["glass-edge"], { best: 80, stars: 4, attempts: 3 });
    assert.deepEqual(Object.keys(p).sort(), ["briefs", "tutorialDone", "v"], "no currency, no unlocks");
  });
  it("reads saved progress strictly and drops what is wrong", () => {
    const good = { v: 1, tutorialDone: true, briefs: { "glass-edge": { best: 80, stars: 4, attempts: 3 } } };
    assert.deepEqual(validateProgress(good), good);
    assert.deepEqual(validateProgress({ v: 2, briefs: {} }), emptyProgress());
    const mixed = validateProgress({ v: 1, tutorialDone: "yes", briefs: { "glass-edge": { best: 180, stars: 4, attempts: 3 }, "BAD ID": { best: 1, stars: 1, attempts: 1 }, catalogue: { best: 50, stars: 2, attempts: 1, locked: true } } });
    assert.deepEqual(mixed, { v: 1, tutorialDone: false, briefs: { catalogue: { best: 50, stars: 2, attempts: 1 } } });
    for (const junk of [null, 3, "x", [], { v: 1, briefs: [] }]) assert.deepEqual(validateProgress(junk), emptyProgress());
  });
  it("survives storage that is blocked or holds junk", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage;
    assert.ok(saveProgress(store, recordAttempt(emptyProgress(), "catalogue", review(77))));
    assert.equal(loadProgress(store).briefs.catalogue.best, 77);
    m.set(PLAY_KEY, "{not json");
    assert.deepEqual(loadProgress(store), emptyProgress());
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } } as unknown as Storage;
    assert.deepEqual(loadProgress(blocked), emptyProgress());
    assert.equal(saveProgress(blocked, emptyProgress()), false);
    assert.deepEqual(loadProgress(null), emptyProgress());
  });
});

describe("Journal records", () => {
  const PNG = new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13)], { type: "image/png" });
  const JPG = new Blob([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 16)], { type: "image/jpeg" });
  const doc: StudioDoc = reduce(defaultDoc(), { type: "setProduct", id: "watch" });
  const entry = (over: Partial<JournalEntry> = {}): JournalEntry => ({ id: "0123456789abcdef", savedAt: "2026-11-29T10:00:00.000Z", width: 960, height: 1200, png: PNG, thumb: JPG, doc, score: null, render: null, ...over });
  const brief = BRIEFS.find((b) => b.id === "catalogue")!;
  it("a stored shot reads back as it was stored, with or without a score", () => {
    const e = entry();
    assert.deepEqual(validateEntry(e.id, toRecord(e)), e);
    const s = { w: 4, h: 4, rgba: new Uint8ClampedArray(64).fill(128), subject: new Uint8Array(16), label: null };
    const review = analyse(s, brief.goals, setupFacts(doc));
    const scored = entry({ score: scoreFromReview(brief.id, brief.title, review) });
    const back = validateEntry(scored.id, toRecord(scored));
    assert.ok(back?.score && back.score.metrics.length === review.metrics.filter((m) => m.weight > 0).length);
  });
  it("anything wrong in a stored record and it is left out, never thrown", () => {
    const e = entry();
    const r = () => toRecord(e) as Record<string, unknown>;
    const bad: [string, unknown, unknown][] = [
      ["a key that is not a content key", "../etc", r()],
      ["no record", e.id, null],
      ["a newer version", e.id, { ...r(), v: 2 }],
      ["a bad date", e.id, { ...r(), savedAt: "yesterday" }],
      ["a huge picture", e.id, { ...r(), width: 99999 }],
      ["no picture", e.id, { ...r(), png: "data:image/png;base64,AAAA" }],
      ["an empty picture", e.id, { ...r(), png: new Blob([]) }],
      ["a setup that is not JSON", e.id, { ...r(), doc: "{nope" }],
      ["an invalid setup", e.id, { ...r(), doc: JSON.stringify({ ...doc, lights: null }) }],
      ["a score out of range", e.id, { ...r(), score: { briefId: "catalogue", briefTitle: "Catalogue white", overall: 140, stars: 4, metrics: [] } }],
      ["an unknown metric", e.id, { ...r(), score: { briefId: "catalogue", briefTitle: "Catalogue white", overall: 70, stars: 3, metrics: [{ key: "vibes", label: "Vibes", score: 10, headline: "Nice." }] } }],
    ];
    for (const [what, key, rec] of bad) assert.equal(validateEntry(key, rec), null, what);
    assert.ok(JOURNAL_LIMITS.entries >= 24 && JOURNAL_LIMITS.entries <= 100);
  });
  it("exported files are named by what they are and when, nothing personal", () => {
    assert.equal(exportName(entry()), "journal-sandbox-2026-11-29-10-00-00.png");
    assert.match(exportName(entry({ score: { briefId: "glass-edge", briefTitle: "Glass edge", overall: 80, stars: 4, metrics: [] } })), /^journal-glass-edge-2026-11-29-10-00-00\.png$/);
  });
  it("keeps the products its setups use from being tidied away", () => {
    const withImport = reduce(defaultDoc(), { type: "setImport", ref: { key: "0123456789abcdef", name: "vase.glb", heightCm: 12, aspect: 0.6 } });
    assert.deepEqual(productKeys([entry({ doc: withImport }), entry({ id: "fedcba9876543210" })]), { imports: ["0123456789abcdef"], pictures: [] });
  });
});

describe("the sandbox and the flag", () => {
  it("no brief changes the mood or the flag: a brief carries goals, never a setup", () => {
    for (const b of BRIEFS) {
      const text = JSON.stringify(BRIEF_FILES.find((x) => (x as { id: string }).id === b.id));
      assert.ok(!/"mood"|"identity"|"flag"|"visible"/.test(text), b.id);
    }
  });
  it("every brief can be started with no progress at all: nothing is gated", () => {
    // starting a brief needs only the brief; progress has no notion of locked
    const p = emptyProgress();
    for (const b of BRIEFS) assert.equal(p.briefs[b.id], undefined);
    assert.ok(!("locked" in p) && !("credits" in p) && !("unlocked" in p));
  });
});
