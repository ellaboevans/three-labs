/**
 * Phase 5 (ADR-005 item 7, PRD-004 stage A): the first-person walk's collision, in Node, through
 * the same Rapier character controller and proxies the browser uses.
 *
 * "No clipping" here means: at no frame does the walker's capsule overlap any proxy. That the
 * proxies contain the drawn props is checked separately, in the browser, against the real meshes
 * (`__walk.coverage()`, recorded in docs/studio/perf/phase5-…).
 */
import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mulberry32 } from "../../dataviz/rng";
import { defaultDoc, lightCfg, LIGHT_IDS, reduce, type StudioDoc } from "../doc";
import { PRESETS } from "../lights";
import { SHOTS } from "../shots";
import { createLapDriver, LAP } from "./lap";
import { BAND, contains, dynamicProxies, lookQ, rotate, staticProxies, WALKABLE, yawQ, type Proxy } from "./proxies";
import { BODY, CENTRE_Y, createWalk, loadRapier, SPEED, type Rapier } from "./walker";

let R: Rapier;
before(async () => {
  R = await loadRapier();
});

const sceneOf = (d: StudioDoc) =>
  dynamicProxies({
    lights: LIGHT_IDS.map((id) => lightCfg(id, d.lights[id])),
    pose: d.camera.pose,
    cards: d.set.cards,
    props: d.set.props,
  });
const DT = 1 / 60;

describe("collision proxies", () => {
  it("cover the room's fixed things and every kind the lap walks into", () => {
    const tags = new Set([...staticProxies(), ...sceneOf(defaultDoc())].map((p) => p.tag));
    for (const t of ["wall:left", "wall:right", "wall:back", "wall:front", "cyc:cove", "turntable", "cstand", "cstand:flag", "vflat", "roadcase", "paperrolls", "tether:desk", "lounge:sofa", "distro"]) {
      assert.ok(tags.has(t), t);
    }
    for (const s of LAP) if ("push" in s) assert.ok([...tags].some((t) => t === s.into), `the lap pushes into ${s.into}, which exists`);
  });

  it("place boxes the way three.js turns things", () => {
    // rotation.y = θ maps +x to (cos θ, 0, -sin θ)
    const v = rotate(yawQ(0.7), [1, 0, 0]);
    assert.ok(Math.abs(v[0] - Math.cos(0.7)) < 1e-12 && Math.abs(v[2] + Math.sin(0.7)) < 1e-12);
    // lookQ turns +z toward the direction, keeping x level
    for (const dir of [[1, 0.3, -2], [-0.2, -1, 0.5], [0, 0, -1], [3, 0, 0]] as [number, number, number][]) {
      const q = lookQ(dir);
      const z = rotate(q, [0, 0, 1]);
      const n = Math.hypot(...dir);
      dir.forEach((d, i) => assert.ok(Math.abs(z[i] - d / n) < 1e-9, `z axis ${i}`));
      assert.ok(Math.abs(rotate(q, [1, 0, 0])[1]) < 1e-9, "x axis stays level");
    }
  });

  it("contain what they say they contain", () => {
    const box: Proxy = { kind: "box", tag: "b", c: [1, 1, 1], h: [1, 0.5, 0.25], q: yawQ(Math.PI / 2) };
    // turned a quarter: the 1 m half-width now runs along z
    assert.ok(contains(box, [1, 1, 1.9]));
    assert.ok(!contains(box, [1.9, 1, 1]));
    assert.ok(contains(box, [1.27, 1, 1], 0.03));
    const cyl: Proxy = { kind: "cyl", tag: "c", c: [0, 1, 0], r: 0.5, hh: 1 };
    assert.ok(contains(cyl, [0.3, 1.9, 0.3]) && !contains(cyl, [0.3, 2.1, 0.3]));
  });

  it("leave the band between the ankles and above the head as the walker's: body fits inside it", () => {
    assert.ok(BODY.skin < BAND.low, "the capsule's bottom is below the band: it steps over floor-level clutter");
    assert.ok(CENTRE_Y + BODY.half + BODY.radius < BAND.high, "the head is inside the checked band");
    assert.ok(BODY.eye < CENTRE_Y + BODY.half + BODY.radius - 0.1, "the eye is inside the capsule");
  });
});

describe("the walker", () => {
  it("walks the scripted lap without clipping, stopped by each thing it walks into", () => {
    const walk = createWalk(R, staticProxies(), { x: 0, z: 11.6 });
    walk.setDynamic(sceneOf(defaultDoc()));
    const lap = createLapDriver(walk, LAP, SPEED.walk);
    let frames = 0;
    let worst: string[] = [];
    while (!lap.status.done && frames < 60 * 600) {
      lap.step(DT);
      frames++;
      const o = walk.overlapping();
      if (o.length) worst = o;
    }
    assert.equal(lap.status.stuck, null, `stuck: ${JSON.stringify(lap.status.stuck)}`);
    assert.ok(lap.status.done);
    assert.deepEqual(worst, [], "the capsule never overlapped a proxy");
    const pushes = LAP.filter((s) => "push" in s) as { into: string }[];
    pushes.forEach((p, i) => assert.equal(lap.status.stoppedBy[i], p.into, `push ${i} into ${p.into}`));
    walk.free();
  });

  it("is deterministic: the same lap ends in the same place", () => {
    const run = () => {
      const walk = createWalk(R, staticProxies(), { x: 0, z: 11.6 });
      walk.setDynamic(sceneOf(defaultDoc()));
      const lap = createLapDriver(walk);
      const trace: number[] = [];
      for (let i = 0; !lap.status.done && i < 36000; i++) {
        lap.step(DT);
        if (i % 97 === 0) trace.push(walk.pos.x, walk.pos.z);
      }
      walk.free();
      return trace;
    };
    assert.deepEqual(run(), run());
  });

  it("never clips, walking straight at every proxy from eight sides", () => {
    for (const d of [defaultDoc(), reduce(defaultDoc(), { type: "applyPreset", key: Object.keys(PRESETS)[3] })]) {
      const dyn = sceneOf(d);
      const walk = createWalk(R, staticProxies(), { x: 0, z: 11 });
      walk.setDynamic(dyn);
      for (const p of [...staticProxies(), ...dyn]) {
        if (p.tag.startsWith("wall")) continue; // walls: pushed into by the lap and the fuzz below
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          walk.placeNear(p.c[0] + Math.cos(a) * 2.5, p.c[2] + Math.sin(a) * 2.5);
          for (let f = 0; f < 150; f++) {
            const dx = p.c[0] - walk.pos.x, dz = p.c[2] - walk.pos.z;
            const n = Math.hypot(dx, dz) || 1;
            walk.move((dx / n) * SPEED.hurry * DT, (dz / n) * SPEED.hurry * DT);
            const o = walk.overlapping();
            assert.deepEqual(o, [], `${p.tag} from side ${k}, frame ${f}`);
          }
        }
      }
      walk.free();
    }
  });

  it("never clips or leaves the room, wandering at random through every lighting preset and the six shots", () => {
    const rnd = mulberry32(5);
    for (const [i, key] of Object.keys(PRESETS).entries()) {
      let d = reduce(defaultDoc(), { type: "applyPreset", key });
      d = reduce(d, { type: "goShot", shot: SHOTS[i % SHOTS.length].key });
      d = reduce(d, { type: "setSet", patch: { props: i % 2 === 0 } });
      const walk = createWalk(R, staticProxies(), { x: 0, z: 11 });
      walk.setDynamic(sceneOf(d));
      let heading = rnd() * Math.PI * 2;
      for (let f = 0; f < 60 * 90; f++) {
        if (f % 90 === 0 || walk.lastHit()) heading += (rnd() - 0.5) * 2.5;
        // frames of very different lengths, including the long first frame after an idle spell (clamped to 0.1 s)
        const dt = f % 200 === 0 ? 0.1 : DT;
        walk.move(-Math.sin(heading) * SPEED.hurry * dt, -Math.cos(heading) * SPEED.hurry * dt);
        assert.deepEqual(walk.overlapping(), [], `${key} frame ${f}`);
        assert.ok(walk.pos.x > WALKABLE.x0 && walk.pos.x < WALKABLE.x1 && walk.pos.z > WALKABLE.z0 && walk.pos.z < WALKABLE.z1);
      }
      walk.free();
    }
  });

  it("does not tunnel through thin things in one long step", () => {
    const walk = createWalk(R, staticProxies(), { x: -8.0, z: -0.6 });
    // the V-flat boards are 8 cm thick; a 2 m step must stop at them, not pass through
    walk.move(0, -2);
    assert.deepEqual(walk.overlapping(), []);
    assert.ok(walk.pos.z > -2.3, `stopped in front of the V-flat (z ${walk.pos.z.toFixed(2)})`);
    walk.placeNear(0, 11);
    walk.move(0, 5);
    assert.ok(walk.pos.z < 13 - 0.25 - BODY.radius + 0.01, "the front wall stops a long step");
    walk.free();
  });

  it("steps aside when the setup moves something onto it", () => {
    const walk = createWalk(R, staticProxies(), { x: 3.2, z: 3.2 });
    const d = defaultDoc();
    walk.setDynamic(sceneOf(d)); // the fill light's softbox and stand are about here
    assert.deepEqual(walk.overlapping(), []);
    // a light moved by undo right where the walker stands
    const moved = reduce(d, { type: "moveLight", id: "key", x: walk.pos.x, z: walk.pos.z });
    walk.setDynamic(sceneOf(moved));
    assert.deepEqual(walk.overlapping(), []);
    walk.free();
  });
});
