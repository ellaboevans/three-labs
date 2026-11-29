/**
 * The photographer (PRD-004, ADR-005 "Phase 7 as built"): the body's budget, navigation, the
 * animation state machine, planted feet, and the one directed action. Run by `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { defaultDoc, LIGHT_IDS, sameDoc, type StudioDoc } from "../doc";
import { PRESETS } from "../lights";
import { createStudioStore, type StudioStore } from "../store";
import { dynamicProxies, staticProxies, type Proxy } from "../walk/proxies";
import { lightCfg } from "../doc";
import { Body } from "./body";
import { homeOf, moveTarget, Photographer, R_BODY, setupField, STEP, type MoveDir } from "./director";
import { Fsm, STATES } from "./fsm";
import { footprintDistance, planPath, type P2 } from "./nav";
import { B, BONES, buildMesh, HEIGHT } from "./rig";

const DIRS: MoveDir[] = ["left", "right", "closer", "further"];
const fresh = (doc?: StudioDoc): StudioStore => {
  const s = createStudioStore({ storage: null, now: () => 0, mood: "noir" });
  if (doc) s.replace(doc, { persist: false });
  return s;
};
const withPreset = (key: string): StudioDoc => {
  const s = fresh();
  s.dispatch({ type: "applyPreset", key });
  return s.get().history.present;
};
const proxiesOf = (d: StudioDoc): Proxy[] => [
  ...staticProxies(),
  ...dynamicProxies({ lights: LIGHT_IDS.map((id) => lightCfg(id, d.lights[id])), pose: d.camera.pose, cards: d.set.cards, props: d.set.props }),
];
/** Exact room around a point, straight from the proxies (not the field the planner uses). */
const roomAt = (list: Proxy[], x: number, z: number) => Math.min(...list.map((p) => footprintDistance(p, x, z)));

/** Run until the photographer is at rest; record planted feet's drift as drawn by the skeleton. */
function run(crew: Photographer, limit = 60) {
  const v = new Vector3();
  const planted: (Vector3 | null)[] = [null, null];
  let slip = 0, t = 0;
  const track: number[] = [];
  while (crew.busy && t < limit) {
    crew.advance(STEP);
    t += STEP;
    const b = crew.body;
    b.fk();
    for (const i of [0, 1]) {
      b.jointInRoom(i === 0 ? B.toeL : B.toeR, v);
      if (b.feet[i].swing) planted[i] = null;
      else if (!planted[i]) planted[i] = v.clone();
      else slip = Math.max(slip, v.distanceTo(planted[i]!));
    }
    track.push(Math.round(b.x * 1e4), Math.round(b.z * 1e4));
  }
  return { slip, t, track };
}

describe("the body (PRD-004 R7)", () => {
  const m = buildMesh();
  it("is within budget: at most 15,000 triangles and 60 bones, one geometry, no texture", () => {
    assert.ok(m.triangles <= 15000, `${m.triangles} triangles`);
    assert.ok(BONES.length <= 60, `${BONES.length} bones`);
    assert.equal(m.geometry.groups.length, 0); // one draw call
    assert.ok(m.geometry.getAttribute("color"));
  });
  it("is skinned soundly: every vertex's weights add up to 1, on real bones", () => {
    const si = m.geometry.getAttribute("skinIndex"), sw = m.geometry.getAttribute("skinWeight");
    for (let i = 0; i < si.count; i++) {
      assert.ok(Math.abs(sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i) - 1) < 1e-5);
      for (const k of [si.getX(i), si.getY(i)]) assert.ok(k >= 0 && k < BONES.length);
    }
  });
  it("stands on the floor and is a person's height", () => {
    const bb = m.geometry.boundingBox!;
    assert.ok(Math.abs(bb.min.y) < 0.01, `lowest point ${bb.min.y}`);
    assert.ok(Math.abs(bb.max.y - HEIGHT) < 0.04, `top ${bb.max.y}`);
  });
});

describe("navigation (PRD-004 R1, ADR-005 §4)", () => {
  const setups: [string, StudioDoc][] = [["default", defaultDoc()], ...Object.keys(PRESETS).map((k) => [k, withPreset(k)] as [string, StudioDoc])];
  it("finds a free place at rest behind the camera in every preset", () => {
    for (const [name, d] of setups) {
      const h = homeOf(d);
      assert.ok(roomAt(proxiesOf(d), h.x, h.z) >= R_BODY, `${name}: ${roomAt(proxiesOf(d), h.x, h.z).toFixed(2)} m of room`);
    }
  });
  it("plans paths that keep the body clear of every proxy, to every light, in every preset", () => {
    let paths = 0;
    for (const [name, d] of setups) {
      const f = setupField(d), list = proxiesOf(d), h = homeOf(d, f);
      for (const id of LIGHT_IDS) {
        const crew = new Photographer(fresh(d));
        crew.move(id, "closer");
        const p = crew.job?.path;
        if (!p) continue;
        paths++;
        const pts = p.points;
        for (let i = 1; i < pts.length; i++) {
          const n = Math.ceil(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) / 0.05);
          for (let k = 0; k <= n; k++) {
            const x = pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * k) / n, z = pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * k) / n;
            // the first metre leaves the place at rest, which is clear already
            if (Math.hypot(x - h.x, z - h.z) < 0.05) continue;
            assert.ok(roomAt(list, x, z) >= R_BODY - 0.01, `${name} ${id}: ${roomAt(list, x, z).toFixed(3)} m at ${x.toFixed(2)},${z.toFixed(2)}`);
          }
        }
      }
    }
    assert.ok(paths >= 18);
  });
  it("goes round what is in the way, and straight when nothing is", () => {
    const f = setupField(defaultDoc());
    // somewhere with a metre of room all round: the path is the straight line
    let a: P2 | null = null;
    for (let x = -10; x <= 10 && !a; x += 0.5) for (let z = -2; z <= 12 && !a; z += 0.5) if (roomAt(proxiesOf(defaultDoc()), x, z) > 1.2 && roomAt(proxiesOf(defaultDoc()), x, z + 0.8) > 1.2) a = [x, z];
    assert.ok(a);
    const open = planPath(f, a!, [a![0], a![1] + 0.8], R_BODY);
    assert.equal(open.points.length, 2);
    // across the turntable: it must go round
    const across = planPath(f, [0, -2.2], [0, 2.8], R_BODY);
    assert.ok(across.reached && across.points.length > 2 && across.length > 5.0, `length ${across.length.toFixed(2)}`);
  });
  it("gets as near as it can to a place it cannot reach, without failing", () => {
    const f = setupField(defaultDoc());
    const p = planPath(f, [5, 6], [0, 0], R_BODY); // the middle of the turntable
    assert.equal(p.reached, false);
    assert.ok(Math.hypot(p.points.at(-1)![0], p.points.at(-1)![1]) < 2.5);
  });
});

describe("the animation state machine (ADR-005 §3)", () => {
  it("allows only the transitions in its table", () => {
    const f = new Fsm();
    assert.equal(f.go("carry"), false); // can't carry without reaching
    assert.equal(f.go("reach"), true);
    assert.equal(f.go("walk"), false); // must let go first
    assert.equal(f.go("carry"), true);
    assert.equal(f.go("release"), true);
    assert.equal(f.go("walk"), true);
  });
  it("crossfades without a jump, and settles after the fade", () => {
    const f = new Fsm();
    f.go("walk");
    for (let i = 0; i < 10; i++) f.update(0.01);
    const before = { ...f.layers() };
    f.go("reach");
    assert.deepEqual({ ...f.layers() }, before);
    f.update(STATES.reach.fade / 2);
    assert.ok(f.layers().grip > 0 && f.layers().grip < 1 && !f.settled);
    f.update(STATES.reach.fade);
    assert.equal(f.layers().grip, 1);
    assert.ok(f.settled);
  });
});

describe("planted feet never slide (DoD: no foot sliding)", () => {
  const drive = (path: (t: number) => [number, number, number], secs: number) => {
    const b = new Body();
    const [x0, z0, y0] = path(0);
    b.teleport(x0, z0, y0);
    const v = new Vector3();
    const planted: (Vector3 | null)[] = [null, null];
    let slip = 0;
    for (let t = STEP; t <= secs; t += STEP) {
      const [x, z, yaw] = path(t);
      b.fsm.go(b.speed > 0.08 ? "walk" : "idle");
      b.tick(STEP, x, z, yaw);
      b.fk();
      for (const i of [0, 1]) {
        b.jointInRoom(i === 0 ? B.toeL : B.toeR, v);
        if (b.feet[i].swing) planted[i] = null;
        else if (!planted[i]) planted[i] = v.clone();
        else slip = Math.max(slip, v.distanceTo(planted[i]!));
      }
    }
    return { slip, steps: b.steps };
  };
  it("walking straight at 1.4 m/s", () => {
    const r = drive((t) => [0, Math.min(t, 1) ** 2 * 0.7 + Math.max(0, t - 1) * 1.4, 0], 6);
    assert.ok(r.slip < 0.001, `${(r.slip * 1000).toFixed(2)} mm`);
    assert.ok(r.steps >= 12);
  });
  it("walking a circle", () => {
    const R = 2.5, w = 1.2 / R;
    const r = drive((t) => [R * Math.cos(w * t) - R, R * Math.sin(w * t), Math.atan2(-Math.sin(w * t), Math.cos(w * t)) + 0 * t], 8);
    assert.ok(r.slip < 0.001, `${(r.slip * 1000).toFixed(2)} mm`);
  });
  it("turning on the spot", () => {
    const r = drive((t) => [0, 0, Math.min(t * 2.4, Math.PI)], 3);
    assert.ok(r.slip < 0.001, `${(r.slip * 1000).toFixed(2)} mm`);
    assert.ok(r.steps >= 3, `${r.steps} steps`);
  });
});

describe('the directed action: "move the key light" (DoD)', () => {
  it("decides the command once: 15° to the camera's left or right, 0.5 m in or out, within a drag's limits", () => {
    const d = defaultDoc();
    const [x, , z] = d.lights.key.pos;
    const r0 = Math.hypot(x, z);
    const c = moveTarget(d, "key", "closer")!;
    assert.ok(Math.abs(Math.hypot(c.x, c.z) - Math.max(1.9, r0 - 0.5)) < 0.002);
    const f = moveTarget(d, "key", "further")!;
    assert.ok(Math.abs(Math.hypot(f.x, f.z) - (r0 + 0.5)) < 0.002);
    // left and right go opposite ways round the subject, by 15°
    const L = moveTarget(d, "key", "left")!, R = moveTarget(d, "key", "right")!;
    const ang = (p: { x: number; z: number }) => Math.atan2(p.z, p.x) - Math.atan2(z, x);
    assert.ok(Math.abs(Math.abs(ang(L)) - Math.PI / 12) < 0.002 && Math.sign(ang(L)) === -Math.sign(ang(R)));
    // camera-left from the default (hero) camera: the light moves the way the camera's left points
    const az = (d.camera.pose.az * Math.PI) / 180;
    const left = [-Math.cos(az), Math.sin(az)];
    assert.ok((L.x - x) * left[0] + (L.z - z) * left[1] > 0);
    // a light at the keep-out cannot come closer
    const s = fresh();
    s.dispatch({ type: "moveLight", id: "key", x: 1.9, z: 0 });
    assert.equal(moveTarget(s.get().history.present, "key", "closer"), null);
  });

  it("watching the job and skipping it end in the same document, for every light and direction", () => {
    for (const [name, base] of [["default", defaultDoc()], ["glass edge", withPreset("stripedge")]] as const)
      for (const id of LIGHT_IDS)
        for (const dir of DIRS) {
          const a = fresh(base), crewA = new Photographer(a);
          const offA = crewA.attach();
          const pastBefore = a.get().history.past.length;
          crewA.move(id, dir);
          assert.notEqual(crewA.getStatus().pending, null);
          const r = run(crewA);
          offA();
          assert.ok(!crewA.busy, `${name} ${id} ${dir}: still busy after ${r.t.toFixed(1)} s`);
          assert.ok(r.slip < 0.001, `${name} ${id} ${dir}: a planted foot moved ${(r.slip * 1000).toFixed(2)} mm`);
          assert.equal(a.get().history.past.length, pastBefore + 1, "one undo step");
          const b = fresh(base), crewB = new Photographer(b);
          crewB.attach();
          crewB.move(id, dir);
          crewB.skip();
          assert.ok(sameDoc(a.get().history.present, b.get().history.present), `${name} ${id} ${dir}: watched and skipped differ`);
          assert.ok(!sameDoc(a.get().history.present, base));
          assert.deepEqual(a.get().preview, {}, "no drag preview left behind");
          assert.equal(a.get().history.present.mood, base.mood);
        }
  });

  it("is the same every time it is played (fixed step)", () => {
    const once = () => {
      const s = fresh(), c = new Photographer(s);
      c.attach();
      c.move("key", "left");
      return run(c).track.join(",");
    };
    assert.equal(once(), once());
  });

  it("applies the change when the light is let go, and comes back to rest", () => {
    const s = fresh(), c = new Photographer(s);
    c.attach();
    const rest = { ...c.rest };
    c.move("key", "left");
    const k0 = s.get().history.present.lights.key.pos;
    let sawPreview = false;
    while (c.getStatus().pending) {
      c.advance(STEP);
      if (!c.getStatus().pending) break; // let go on this step: applied now
      if (s.get().preview.key) sawPreview = true;
      assert.deepEqual(s.get().history.present.lights.key.pos, k0, "not in the document while carried");
    }
    assert.ok(sawPreview, "the carried light is drawn as a drag preview");
    run(c);
    assert.ok(Math.hypot(c.body.x - rest.x, c.body.z - rest.z) < 0.01 && !c.busy);
    assert.ok(c.timings[0] > 2 && c.timings[0] < 30, `${c.timings[0]} s`);
  });

  it("a conflicting change finishes the job first: a preset, undo, or another move of the light", () => {
    // preset mid-walk = skip, then the preset
    const a = fresh(), ca = new Photographer(a);
    ca.attach();
    ca.move("key", "left");
    for (let i = 0; i < 300; i++) ca.advance(STEP);
    a.dispatch({ type: "applyPreset", key: "butterfly" });
    assert.equal(ca.job, null);
    const b = fresh(), cb = new Photographer(b);
    cb.attach();
    cb.move("key", "left");
    cb.skip();
    b.dispatch({ type: "applyPreset", key: "butterfly" });
    assert.ok(sameDoc(a.get().history.present, b.get().history.present));
    // undo mid-walk: the move is applied, then undone; the light is where it began
    const u = fresh(), cu = new Photographer(u);
    cu.attach();
    const k0 = u.get().history.present.lights.key.pos;
    cu.move("key", "left");
    for (let i = 0; i < 300; i++) cu.advance(STEP);
    u.undo();
    assert.deepEqual(u.get().history.present.lights.key.pos, k0);
    u.redo();
    assert.deepEqual(u.get().history.present.lights.key.pos, [moveTarget(defaultDoc(), "key", "left")!.x, k0[1], moveTarget(defaultDoc(), "key", "left")!.z]);
    // the user drags the same light: finished first
    const g = fresh(), cg = new Photographer(g);
    cg.attach();
    cg.move("key", "left");
    g.setPreview("key", -3, 3);
    assert.equal(cg.getStatus().pending, null);
  });

  it("other changes go ahead around the work and the end is the same as skipping first", () => {
    const a = fresh(), ca = new Photographer(a);
    ca.attach();
    ca.move("key", "left");
    for (let i = 0; i < 200; i++) ca.advance(STEP);
    a.dispatch({ type: "setBackdrop", color: "#f1efea" });
    a.dispatch({ type: "setLight", id: "fill", patch: { intensity: 9 } });
    assert.notEqual(ca.getStatus().pending, null, "still working");
    run(ca);
    const b = fresh(), cb = new Photographer(b);
    cb.attach();
    cb.move("key", "left");
    cb.skip();
    b.dispatch({ type: "setBackdrop", color: "#f1efea" });
    b.dispatch({ type: "setLight", id: "fill", patch: { intensity: 9 } });
    assert.ok(sameDoc(a.get().history.present, b.get().history.present));
  });

  it("plans again when the setup changes under a walk", () => {
    const s = fresh(), c = new Photographer(s);
    c.attach();
    c.move("rim", "left");
    for (let i = 0; i < 120; i++) c.advance(STEP);
    s.dispatch({ type: "goShot", shot: "low" });
    c.refresh();
    const before = c.replans;
    c.advance(STEP * 2);
    assert.equal(c.replans, before + 1);
    const r = run(c);
    assert.ok(!c.busy && r.slip < 0.001);
  });

  it("with reduced motion, the change is at once and there is no walking (DoD: teleports)", () => {
    const s = fresh(), c = new Photographer(s);
    c.attach();
    c.setReduced(true);
    const rest = { ...c.rest };
    c.move("key", "left");
    assert.equal(c.getStatus().pending, null, "applied at once");
    const st = s.get().history.present.lights.key.pos;
    assert.deepEqual([st[0], st[2]], [moveTarget(defaultDoc(), "key", "left")!.x, moveTarget(defaultDoc(), "key", "left")!.z]);
    // appears beside the moved light, holding it
    assert.ok(Math.hypot(c.body.x - rest.x, c.body.z - rest.z) > 2);
    assert.equal(c.body.gripOn, true);
    const r = run(c);
    assert.equal(c.body.steps, 0, "no steps taken");
    assert.ok(r.t < 1.6, `${r.t.toFixed(2)} s`);
    assert.ok(Math.hypot(c.body.x - rest.x, c.body.z - rest.z) < 0.01);
    // and a camera move puts them in their new place at once
    s.dispatch({ type: "goShot", shot: "low" });
    c.refresh();
    assert.ok(!c.busy || c.job === null);
    assert.ok(Math.hypot(c.body.x - c.rest.x, c.body.z - c.rest.z) < 0.01);
  });
});
