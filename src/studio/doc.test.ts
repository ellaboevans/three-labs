/** Scene document tests (ADR-004): reducer, undo and redo, validation. Run with `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  apply,
  COALESCE_MS,
  defaultDoc,
  DOC_MAX_BYTES,
  HISTORY_LIMIT,
  parseDoc,
  reduce,
  redo,
  startHistory,
  undo,
  validateDoc,
  type Command,
  type StudioDoc,
} from "./doc";
import { PRESETS } from "./lights";
import { SHOTS } from "./shots";

const run = (cmds: Command[], doc = defaultDoc()) => cmds.reduce(reduce, doc);
const roundTrip = (d: StudioDoc) => parseDoc(JSON.stringify(d));

describe("document", () => {
  it("the default document is valid and survives a JSON round trip unchanged", () => {
    const d = defaultDoc();
    const r = roundTrip(d);
    assert.ok(r.ok, !r.ok ? r.error : "");
    assert.deepEqual(r.ok && r.doc, d);
  });
  it("is small (well under the size limit)", () => {
    assert.ok(JSON.stringify(defaultDoc()).length < DOC_MAX_BYTES / 10);
  });
  it("always carries the Ghana flag, visible (ADR-007)", () => {
    assert.deepEqual(defaultDoc().identity, { flag: { country: "GH", visible: true } });
  });
});

describe("reducer", () => {
  it("never mutates the document it is given", () => {
    const d = defaultDoc();
    const frozen = JSON.stringify(d);
    run([{ type: "moveLight", id: "key", x: 3, z: 4 }, { type: "applyPreset", key: "butterfly" }, { type: "setPose", patch: { az: 40 } }], d);
    assert.equal(JSON.stringify(d), frozen);
  });
  it("applying a preset sets lights, backdrop and cards, and marks the preset", () => {
    const d = run([{ type: "applyPreset", key: "rimlit" }]);
    const p = PRESETS.rimlit;
    assert.equal(d.preset, "rimlit");
    assert.equal(d.backdrop.color, p.backdrop);
    assert.equal(d.set.cards, p.flags);
    assert.deepEqual(d.lights.key.pos, p.lights.key.pos);
    assert.equal(d.lights.fill.temp, p.lights.fill.temp);
  });
  it("changing a light by hand clears the preset", () => {
    assert.equal(run([{ type: "setLight", id: "fill", patch: { intensity: 9 } }]).preset, null);
    assert.equal(run([{ type: "moveLight", id: "rim", x: 2, z: -2 }]).preset, null);
  });
  it("clamps every value to the UI's ranges", () => {
    const d = run([
      { type: "moveLight", id: "key", x: 99, z: -99 },
      { type: "setLight", id: "key", patch: { intensity: 1e6, temp: 1, size: -5, y: 50 } },
      { type: "setPose", patch: { dist: 0, focal: 9999, aperture: 0.1 } },
      { type: "setExposure", ev: 10 },
    ]);
    assert.deepEqual(d.lights.key.pos, [9.5, 3.6, -2.6]);
    assert.equal(d.lights.key.intensity, 40);
    assert.equal(d.lights.key.temp, 2500);
    assert.equal(d.lights.key.size, 0.6);
    assert.equal(d.camera.pose.dist, 0.4);
    assert.equal(d.camera.pose.focal, 135);
    assert.equal(d.camera.pose.aperture, 1.4);
    assert.equal(d.camera.ev, 2);
    assert.ok(roundTrip(d).ok, "anything the reducer makes is valid");
  });
  it("ignores unknown presets, views, shots, colours and non-finite numbers", () => {
    const d = defaultDoc();
    for (const cmd of [
      { type: "applyPreset", key: "nope" },
      { type: "setView", view: "basement" },
      { type: "goShot", shot: "selfie" },
      { type: "setBackdrop", color: "red" },
      { type: "moveLight", id: "key", x: NaN, z: 1 },
      { type: "setExposure", ev: Infinity },
    ] as Command[]) {
      assert.equal(reduce(d, cmd), d, cmd.type);
    }
  });
  it("a shot sets the pose and remembers the shot; a hand-set pose forgets it", () => {
    const low = SHOTS.find((s) => s.key === "low")!;
    const d = run([{ type: "goShot", shot: "low" }]);
    assert.deepEqual(d.camera.pose, low.pose);
    assert.equal(d.camera.shot, "low");
    assert.equal(reduce(d, { type: "setPose", patch: { h: 1 } }).camera.shot, null);
  });
});

describe("undo and redo", () => {
  it("work for light moves, backdrop and camera changes", () => {
    let h = startHistory(defaultDoc());
    const d0 = h.present;
    h = apply(h, { type: "moveLight", id: "key", x: -3, z: 1 }, 0);
    h = apply(h, { type: "setBackdrop", color: "#f1efea" }, 2000);
    h = apply(h, { type: "goShot", shot: "macro" }, 4000);
    h = apply(h, { type: "setMode", mode: "camera" }, 6000);
    const d4 = h.present;
    h = undo(undo(undo(undo(h))));
    assert.deepEqual(h.present, d0);
    h = redo(h);
    assert.deepEqual(h.present.lights.key.pos, [-3, d0.lights.key.pos[1], 1]);
    h = redo(redo(redo(h)));
    assert.deepEqual(h.present, d4);
  });
  it("a new change after undo drops the redo branch", () => {
    let h = startHistory(defaultDoc());
    h = apply(h, { type: "setBackdrop", color: "#f1efea" }, 0);
    h = undo(h);
    h = apply(h, { type: "setBackdrop", color: "#17171b" }, 5000);
    assert.equal(h.future.length, 0);
    assert.equal(redo(h), h);
  });
  it("a slider drag (many values within a second) is one undo step", () => {
    let h = startHistory(defaultDoc());
    const before = h.present.lights.fill.intensity;
    for (let i = 0; i < 30; i++) h = apply(h, { type: "setLight", id: "fill", patch: { intensity: 4 + i * 0.5 } }, i * 16);
    assert.equal(h.past.length, 1);
    assert.equal(h.present.lights.fill.intensity, 4 + 29 * 0.5);
    assert.equal(undo(h).present.lights.fill.intensity, before);
  });
  it("the same slider moved again after a pause is a separate step", () => {
    let h = startHistory(defaultDoc());
    h = apply(h, { type: "setExposure", ev: 0.5 }, 0);
    h = apply(h, { type: "setExposure", ev: 1 }, COALESCE_MS + 1);
    assert.equal(h.past.length, 2);
  });
  it("a change that changes nothing is not an undo step", () => {
    let h = startHistory(defaultDoc());
    h = apply(h, { type: "setMode", mode: "studio" }, 0);
    h = apply(h, { type: "setBackdrop", color: h.present.backdrop.color }, 10);
    assert.equal(h.past.length, 0);
  });
  it("quality is a device setting: not an undo step, and undo keeps the current choice", () => {
    let h = startHistory(defaultDoc());
    h = apply(h, { type: "setBackdrop", color: "#f1efea" }, 0);
    h = apply(h, { type: "setQuality", quality: "low" }, 10);
    assert.equal(h.past.length, 1);
    h = undo(h);
    assert.equal(h.present.quality, "low");
    assert.equal(h.present.backdrop.color, defaultDoc().backdrop.color);
  });
  it(`keeps at most ${HISTORY_LIMIT} steps`, () => {
    let h = startHistory(defaultDoc());
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) h = apply(h, { type: "setSpin", spin: i % 2 === 0 }, i * 5000);
    assert.equal(h.past.length, HISTORY_LIMIT);
  });
});

describe("validation of saved data", () => {
  const bad = (mutate: (d: Record<string, unknown>) => void) => {
    const d = JSON.parse(JSON.stringify(defaultDoc()));
    mutate(d);
    return parseDoc(JSON.stringify(d));
  };
  const rejects = (r: ReturnType<typeof parseDoc>, match: RegExp) => {
    assert.equal(r.ok, false);
    assert.match(!r.ok ? r.error : "", match);
  };

  it("accepts every document the reducer can make from any preset and shot", () => {
    for (const p of Object.keys(PRESETS)) for (const s of SHOTS) {
      const r = roundTrip(run([{ type: "applyPreset", key: p }, { type: "goShot", shot: s.key }, { type: "setMode", mode: "camera" }]));
      assert.ok(r.ok, `${p}/${s.key}: ${!r.ok ? r.error : ""}`);
    }
  });
  it("rejects text that is not JSON, not an object, or too large, without throwing", () => {
    rejects(parseDoc("{not json"), /not valid JSON/);
    rejects(parseDoc("42"), /not an object/);
    rejects(parseDoc("null"), /not an object/);
    rejects(parseDoc(" ".repeat(DOC_MAX_BYTES + 1)), /limit/);
    rejects(validateDoc(undefined), /not an object/);
  });
  it("rejects other versions", () => {
    rejects(bad((d) => (d.v = 2)), /version 2/);
    rejects(bad((d) => delete d.v), /version/);
  });
  it("names the field that is wrong", () => {
    rejects(bad((d) => ((d.lights as Record<string, Record<string, unknown>>).key.intensity = "bright")), /lights\.key\.intensity/);
    rejects(bad((d) => ((d.lights as Record<string, Record<string, unknown>>).rim.pos = [0, 99, 0])), /lights\.rim\.pos y/);
    rejects(bad((d) => ((d.camera as Record<string, unknown>).view = "roof")), /camera\.view/);
    rejects(bad((d) => ((d.backdrop as Record<string, unknown>).color = "url(javascript:alert(1))")), /backdrop\.color/);
    rejects(bad((d) => (d.quality = "ultra")), /quality/);
    rejects(bad((d) => delete (d.lights as Record<string, unknown>).fill), /lights\.fill/);
  });
  it("rejects NaN and Infinity smuggled as numbers", () => {
    const text = JSON.stringify(defaultDoc()).replace('"ev":0', '"ev":1e999');
    rejects(parseDoc(text), /camera\.ev/);
  });
  it("cannot hide the Ghana flag", () => {
    rejects(bad((d) => ((d.identity as { flag: { visible: boolean } }).flag.visible = false)), /Ghana flag/);
  });
  it("drops unknown extra fields", () => {
    const r = bad((d) => ((d as Record<string, unknown>).__proto__x = 1));
    assert.ok(r.ok);
    assert.equal("__proto__x" in (r.ok ? r.doc : {}), false);
  });
});
