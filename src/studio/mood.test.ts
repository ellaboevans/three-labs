/** Phase 4 (PRD-001 "Mood", ADR-002): moods, the lightmap layout, the document's mood and the store's entry logic. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ATLAS_M, CHARTS, chartAt, chartUv, GUTTER_M, SWEEP_LENGTH, texelCm, type ChartId } from "./bake/atlas";
import { BAKE_META } from "./bake/bakeMeta";
import { apply, defaultDoc, DOC_VERSION, parseDoc, reduce, redo, startHistory, undo, validateDoc } from "./doc";
import { FLAG_H, FLAG_W, US_FLAG_W } from "./flagGeometry";
import { BAKE_COMPONENTS, isMood, MOODS, MOOD_SPECS } from "./mood";
import { CYC, ROOM } from "./shots";
import { createStudioStore, PICK_MOOD_KEY, STORAGE_KEY } from "./store";

/** A stand-in for localStorage. `blocked` makes every call throw, as a browser that blocks storage does. */
function memory(blocked = false): Storage {
  const m = new Map<string, string>();
  const guard = () => {
    if (blocked) throw new Error("blocked");
  };
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => (guard(), m.get(k) ?? null),
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => (guard(), void m.delete(k)),
    setItem: (k, v) => (guard(), void m.set(k, v)),
  };
}

describe("moods", () => {
  it("there are two, Noir and Daylight, each fully specified", () => {
    assert.deepEqual([...MOODS], ["noir", "daylight"]);
    for (const m of MOODS) {
      const s = MOOD_SPECS[m];
      assert.ok(s.label && s.blurb.length > 10 && s.detail.length > 20);
      assert.match(s.background, /^#[0-9a-f]{6}$/);
      assert.ok(s.fill.intensity > 0);
      for (const k of BAKE_COMPONENTS) {
        assert.ok(s.bake[k].k >= 0 && s.bake[k].color.every((c) => c >= 0 && c <= 1), `${m}.${k}`);
      }
    }
    assert.ok(isMood("noir") && isMood("daylight") && !isMood("dusk") && !isMood(null));
  });
  it("Noir is night with the work lights; Daylight is window light with a brighter room", () => {
    const n = MOOD_SPECS.noir, d = MOOD_SPECS.daylight;
    assert.equal(n.bake.windows.k, 0, "no daylight in Noir");
    assert.ok(d.bake.windows.k > 0);
    assert.ok(Math.max(...n.windowGlow) < 0.3 && Math.min(...d.windowGlow) > 1, "dark panes at night, glowing panes by day");
    assert.ok(d.bake.dome.k > n.bake.dome.k && d.fill.intensity > n.fill.intensity);
    assert.ok(n.bake.work.k > d.bake.work.k, "work lights lower by day");
    assert.ok(n.bake.picture.k > 0 && d.bake.picture.k > 0, "the flags' picture lights are on in both");
  });
  it("each mood has its own lightmap file, and only one size is shipped", () => {
    assert.notEqual(BAKE_META.noir.file, BAKE_META.daylight.file);
    for (const m of MOODS) {
      assert.match(BAKE_META[m].file, new RegExp(`^${m}\\.(webp|png)$`));
      assert.ok(BAKE_META[m].max > 0 && BAKE_META[m].res === 2048 && BAKE_META[m].version.length >= 8);
    }
  });
});

describe("lightmap layout", () => {
  const ids = Object.keys(CHARTS) as ChartId[];
  it("every chart is inside the square, a gutter from the edge and from every other chart", () => {
    for (const a of ids) {
      const c = CHARTS[a];
      assert.ok(c.x >= GUTTER_M - 1e-9 && c.y >= GUTTER_M - 1e-9 && c.x + c.w <= ATLAS_M - GUTTER_M + 1e-9 && c.y + c.h <= ATLAS_M - GUTTER_M + 1e-9, a);
      for (const b of ids) {
        if (a >= b) continue;
        const d = CHARTS[b];
        const gapX = Math.max(d.x - (c.x + c.w), c.x - (d.x + d.w)), gapY = Math.max(d.y - (c.y + c.h), c.y - (d.y + d.h));
        assert.ok(Math.max(gapX, gapY) >= GUTTER_M - 1e-9, `${a} and ${b} are ${Math.max(gapX, gapY).toFixed(2)} m apart`);
      }
    }
  });
  it("charts are the real size of their surfaces (flags at 1.5 times)", () => {
    const W = ROOM.x1 - ROOM.x0, D = ROOM.z1 - ROOM.z0;
    assert.deepEqual([CHARTS.floor.w, CHARTS.floor.h], [W, D]);
    for (const w of ["wallBack", "wallFront"] as const) assert.deepEqual([CHARTS[w].w, CHARTS[w].h], [W, ROOM.h]);
    for (const w of ["wallLeft", "wallRight"] as const) assert.deepEqual([CHARTS[w].w, CHARTS[w].h], [D, ROOM.h]);
    assert.equal(CHARTS.sweep.w, CYC.halfW * 2);
    assert.ok(CHARTS.sweep.h >= SWEEP_LENGTH && CHARTS.sweep.h < SWEEP_LENGTH + 0.1);
    assert.ok(Math.abs(SWEEP_LENGTH - (10 + Math.PI + 5)) < 1e-9, "floor run, quarter-round fillet of radius 2, wall");
    assert.deepEqual([CHARTS.flagGH.w, CHARTS.flagGH.h], [FLAG_W * 1.5, FLAG_H * 1.5]);
    assert.ok(Math.abs(CHARTS.flagUS.w - US_FLAG_W * 1.5) < 1e-9);
  });
  it("a surface's own uv maps onto its chart, corner to corner", () => {
    // a plane: uv 0..1
    const f = chartUv("floor", [0, 0, 1, 1]);
    assert.ok(Math.abs(f[0] * ATLAS_M - CHARTS.floor.x) < 1e-5 && Math.abs(f[3] * ATLAS_M - (CHARTS.floor.y + CHARTS.floor.h)) < 1e-5);
    // the sweep: uv in units of 2.5 m, across then along
    const s = chartUv("sweep", [0, 0, 9 / 2.5, SWEEP_LENGTH / 2.5]);
    assert.ok(Math.abs(s[2] * ATLAS_M - (CHARTS.sweep.x + 9)) < 1e-5 && s[3] * ATLAS_M <= CHARTS.sweep.y + CHARTS.sweep.h + 1e-5);
    // an end cap: the shape's x runs 1..3, y 0..2
    const c = chartUv("capR", [1, 0, 3, 2]);
    assert.ok(Math.abs(c[0] * ATLAS_M - CHARTS.capR.x) < 1e-5 && Math.abs(c[2] * ATLAS_M - (CHARTS.capR.x + 2)) < 1e-5);
    for (const id of ids) {
      const mid = chartUv(id, [id === "sweep" ? 1.8 : id.startsWith("cap") ? 2 : 0.5, id === "sweep" ? 3 : id.startsWith("cap") ? 1 : 0.5]);
      assert.equal(chartAt(mid[0], mid[1]), id, `the middle of ${id} is in its own chart`);
    }
    assert.equal(chartAt(0.001, 0.001), null, "the gutter belongs to no chart");
  });
  it("walls let the fill light through; everything else shadows it", () => {
    for (const id of ids) assert.equal(CHARTS[id].group, id.startsWith("wall") ? "wall" : "solid", id);
  });
  it("is about 2 cm a texel at the shipped size", () => {
    assert.ok(texelCm(2048) > 1.9 && texelCm(2048) < 2.1);
    assert.ok(GUTTER_M / (ATLAS_M / 2048) >= 16, "the gutter is at least 16 texels");
  });
});

describe("document: mood", () => {
  it("defaults to Noir, takes Daylight, and survives a save and load", () => {
    assert.equal(defaultDoc().mood, "noir");
    const d = reduce(defaultDoc(), { type: "setMood", mood: "daylight" });
    assert.equal(d.mood, "daylight");
    const r = parseDoc(JSON.stringify(d));
    assert.ok(r.ok && r.from === DOC_VERSION);
    assert.deepEqual(r.ok && r.doc, d);
    assert.equal(reduce(d, { type: "setMood", mood: "dusk" as never }), d, "an unknown mood is ignored");
  });
  it("mood is not an undo step, and undo and redo never change it", () => {
    let h = startHistory(defaultDoc());
    h = apply(h, { type: "setBackdrop", color: "#f4f2ee" }, 0);
    h = apply(h, { type: "setMood", mood: "daylight" }, 5000);
    assert.equal(h.past.length, 1, "choosing the mood adds no undo step");
    h = undo(h);
    assert.equal(h.present.mood, "daylight", "undo keeps the room");
    assert.equal(h.present.backdrop.color, defaultDoc().backdrop.color);
    h = redo(h);
    assert.equal(h.present.mood, "daylight");
  });
  it("validation: names a bad mood; setups from before moods are upgraded as Noir", () => {
    const d = JSON.parse(JSON.stringify(defaultDoc()));
    d.mood = "dusk";
    const bad = validateDoc(d);
    assert.equal(bad.ok, false);
    assert.match(!bad.ok ? bad.error : "", /mood must be one of noir, daylight/);
    const v3 = JSON.parse(JSON.stringify(defaultDoc()));
    v3.v = 3;
    const up = validateDoc(v3);
    assert.ok(up.ok && up.from === 3);
    assert.deepEqual(up.ok && up.doc, defaultDoc());
    v3.mood = "daylight"; // version 3 had no Daylight
    assert.equal(validateDoc(v3).ok, false);
  });
});

describe("store: the entry screen", () => {
  const fresh = (s: Storage) => createStudioStore({ storage: s, now: () => 0 });
  it("first visit: no mood until one is chosen; the choice is saved at once and fixes the session", () => {
    const s = memory();
    const store = fresh(s);
    assert.equal(store.get().mood, null);
    assert.equal(store.get().changingMood, false);
    assert.equal(s.getItem(STORAGE_KEY), null, "nothing is saved before the choice");
    store.chooseMood("daylight");
    assert.equal(store.get().mood, "daylight");
    assert.equal(store.get().history.present.mood, "daylight");
    assert.equal(JSON.parse(s.getItem(STORAGE_KEY)!).mood, "daylight", "saved without waiting");
    assert.equal(store.get().history.past.length, 0, "not an undo step");
    store.chooseMood("noir");
    assert.equal(store.get().mood, "daylight", "no second choice in the same session");
  });
  it("next visit: straight into the remembered mood", () => {
    const s = memory();
    fresh(s).chooseMood("daylight");
    const again = fresh(s);
    assert.equal(again.get().mood, "daylight");
    assert.equal(again.get().history.present.mood, "daylight");
  });
  it("choosing Noir, the default, is remembered too", () => {
    const s = memory();
    fresh(s).chooseMood("noir");
    assert.equal(fresh(s).get().mood, "noir");
  });
  it("a setup saved before moods existed shows the entry screen once, and keeps its setup", () => {
    const s = memory();
    const old = JSON.parse(JSON.stringify(reduce(defaultDoc(), { type: "setBackdrop", color: "#f4f2ee" })));
    old.v = 3;
    s.setItem(STORAGE_KEY, JSON.stringify(old));
    const store = fresh(s);
    assert.equal(store.get().mood, null, "not chosen yet");
    assert.equal(store.get().history.present.backdrop.color, "#f4f2ee", "the setup is kept");
    store.chooseMood("daylight");
    assert.equal(fresh(s).get().history.present.backdrop.color, "#f4f2ee");
    assert.equal(fresh(s).get().mood, "daylight");
  });
  it("the mood cannot change during a session: not by command, undo, redo, reset or the harness", () => {
    const store = fresh(memory());
    store.chooseMood("daylight");
    store.dispatch({ type: "setMood", mood: "noir" });
    assert.equal(store.get().history.present.mood, "daylight", "a setMood command is ignored");
    store.dispatch({ type: "setBackdrop", color: "#f4f2ee" });
    store.replace({ ...defaultDoc() }, { undoable: true }); // Reset setup: the default document says Noir
    assert.equal(store.get().history.present.mood, "daylight", "reset keeps the room");
    store.undo();
    assert.equal(store.get().history.present.mood, "daylight");
    assert.equal(store.get().history.present.backdrop.color, "#f4f2ee");
    store.redo();
    assert.equal(store.get().history.present.mood, "daylight");
    store.replace({ ...defaultDoc(), mood: "noir" }, { persist: false }); // the perf harness loading a scene
    assert.equal(store.get().history.present.mood, "daylight");
    assert.equal(store.get().mood, "daylight");
  });
  it("changing mood: the setup is saved, the next load shows the entry screen, and the setup is kept", () => {
    const s = memory();
    const store = fresh(s);
    store.chooseMood("noir");
    store.dispatch({ type: "setBackdrop", color: "#1f3350" });
    store.dispatch({ type: "setProduct", id: "watch" });
    assert.equal(store.prepareMoodChange(), true, "saved now, not after the usual delay");
    assert.equal(s.getItem(PICK_MOOD_KEY), "1");
    assert.equal(JSON.parse(s.getItem(STORAGE_KEY)!).subject.id, "watch");
    // the page reloads
    const next = fresh(s);
    assert.equal(next.get().mood, null);
    assert.equal(next.get().changingMood, true);
    assert.equal(next.get().history.present.mood, "noir", "the entry screen can mark the current mood");
    next.chooseMood("daylight");
    const doc = next.get().history.present;
    assert.deepEqual([doc.mood, doc.backdrop.color, doc.subject.id], ["daylight", "#1f3350", "watch"]);
    assert.equal(s.getItem(PICK_MOOD_KEY), null, "asked once");
    assert.equal(fresh(s).get().mood, "daylight", "and remembered");
  });
  it("storage blocked: the entry screen every visit, and changing mood says the setup is not saved", () => {
    for (const s of [null, memory(true)]) {
      const store = createStudioStore({ storage: s, now: () => 0 });
      assert.equal(store.get().mood, null);
      store.chooseMood("daylight");
      assert.equal(store.get().mood, "daylight", "the session still works");
      assert.equal(store.prepareMoodChange(), false);
    }
  });
  it("development tools can start in a mood without the entry screen", () => {
    const store = createStudioStore({ storage: memory(), now: () => 0, mood: "daylight" });
    assert.equal(store.get().mood, "daylight");
    assert.equal(store.get().history.present.mood, "daylight");
  });
});
