/**
 * The path-traced Render (PHASES "Phase 8b", ADR-011): its fixed rules, the plan worked out from
 * the scene document (every light and the camera carry over; the set only), the material
 * library's traced counterparts, and how a kept Render is recorded. Run by `npm test`.
 *
 * The tracers themselves need a GPU and are checked in the browser (see the evidence folder).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ASPECTS, defaultDoc, LIGHT_IDS, reduce, type Command, type StudioDoc } from "../doc";
import { GHANA_FLAG, US_FLAG } from "../identity";
import { kelvinToColor, panelDims, PRESETS, SUBJECT_Y } from "../lights";
import {
  FABRICS,
  GEM_DEFS,
  GLASSES,
  MATERIAL_LIBRARY,
  METALS,
  PICTURE_SURFACES,
  PLASTICS,
  TRACED_BOUNCES,
  TRACED_SET,
  tracedFabric,
  tracedGem,
  tracedGlass,
  tracedMatte,
  tracedMetal,
  tracedPaper,
  tracedPicture,
  tracedPlastic,
  type TracedDef,
} from "../materials";
import { MOODS, MOOD_SPECS } from "../mood";
import { exportName, toRecord, validateEntry, type JournalEntry } from "../play/journal";
import { frameOf, PRESET_IDS, productOf, SET_SCALE } from "../products/catalog";
import { focusDistance, poseToPos, SHOTS } from "../shots";
import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from "three";
import { strapMesh } from "../products/shapes";
import { PLAN_ROLES, renderPlan, VIEWFINDER_SHARE } from "./plan";
import { faceOutward, signedVolume } from "./winding";
import {
  chooseTracer,
  clampTarget,
  isSoftwareGL,
  RENDER_LABEL,
  RENDER_LONG_SIDE,
  RENDER_SAMPLES,
  renderCaption,
  renderFileName,
  stopReason,
  type RenderInfo,
} from "./rules";

const run = (doc: StudioDoc, ...cmds: Command[]) => cmds.reduce(reduce, doc);
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;
const M3 = "ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)";

describe("the Render's rules", () => {
  it("is always called the same thing", () => {
    assert.equal(RENDER_LABEL, "Render (path traced, set only)");
  });

  it("aims for 128 samples a pixel and never more than 256", () => {
    assert.deepEqual(RENDER_SAMPLES, { standard: 128, cap: 256 });
    assert.equal(clampTarget(undefined), 128);
    assert.equal(clampTarget(64), 64);
    assert.equal(clampTarget(256), 256);
    assert.equal(clampTarget(100_000), 256, "whatever is asked, the cap holds");
    assert.equal(clampTarget(0), 1);
  });

  it("stops on the least-sampled pixel, not the average", () => {
    // the WebGPU tracer's slow pixels trail the average: an average at the target is not finished
    assert.equal(stopReason({ min: 64, avg: 128, max: 128 }, 128), null);
    assert.equal(stopReason({ min: 127, avg: 127.9, max: 128 }, 128), null);
    assert.equal(stopReason({ min: 128, avg: 128, max: 128 }, 128), "target");
    // and the cap ends it whatever the slowest pixel has reached, so it always ends
    assert.equal(stopReason({ min: 70, avg: 256, max: 400 }, 128), "cap");
    assert.equal(stopReason({ min: 0, avg: 0, max: 0 }, 128), null);
  });

  it("uses WebGPU first, and the WebGL tracer where WebGPU is missing", () => {
    assert.deepEqual(chooseTracer({ glRenderer: M3, webgpu: "ok", webglFloat: true }), { ok: true, order: ["webgpu", "webgl"] });
    assert.deepEqual(chooseTracer({ glRenderer: M3, webgpu: "none", webglFloat: true }), { ok: true, order: ["webgl"] });
    assert.deepEqual(chooseTracer({ glRenderer: M3, webgpu: "software", webglFloat: true }), { ok: true, order: ["webgl"] });
    assert.deepEqual(chooseTracer({ glRenderer: M3, webgpu: "ok", webglFloat: false }), { ok: true, order: ["webgpu"] });
  });

  it("refuses on software rendering, and when neither tracer can start, and says why", () => {
    for (const name of ["ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)", "llvmpipe (LLVM 15.0.7, 256 bits)", "Microsoft Basic Render Driver"]) {
      assert.ok(isSoftwareGL(name), name);
      // even if a WebGPU adapter is on offer: a software picture is refused, not faked
      const a = chooseTracer({ glRenderer: name, webgpu: "ok", webglFloat: true });
      assert.ok(!a.ok && a.reason.includes("software rendering") && a.reason.includes(name));
    }
    assert.ok(!isSoftwareGL(M3) && !isSoftwareGL(null));
    const none = chooseTracer({ glRenderer: M3, webgpu: "none", webglFloat: false });
    assert.ok(!none.ok && /neither path tracer can start/.test(none.reason) && /no WebGPU/.test(none.reason) && /floating-point/.test(none.reason));
    const soft = chooseTracer({ glRenderer: null, webgpu: "software", webglFloat: false });
    assert.ok(!soft.ok && /only offered in software/.test(soft.reason));
  });

  it("names its files and its caption by what the picture is", () => {
    const done: RenderInfo = { tracer: "webgpu", samples: 128, target: 128, stopped: false };
    const cut: RenderInfo = { tracer: "webgl", samples: 41, target: 128, stopped: true };
    assert.equal(renderFileName("Bottle", "4:5", done), "render-path-traced-set-only-bottle-4x5-128spp-webgpu.png");
    assert.equal(renderFileName("My vase (2).glb", "16:9", cut), "render-path-traced-set-only-my-vase-2-glb-16x9-41spp-webgl-stopped.png");
    assert.equal(renderCaption(done), "Render (path traced, set only) · WebGPU · 128 samples per pixel");
    assert.equal(renderCaption(cut), "Render (path traced, set only) · WebGL · stopped at 41 of 128 samples per pixel");
  });
});

describe("document to Render: every light and the camera carry over", () => {
  const setups: [string, StudioDoc][] = [["default", defaultDoc()], ...Object.keys(PRESETS).map((k) => [k, run(defaultDoc(), { type: "applyPreset", key: k })] as [string, StudioDoc])];

  it("every softbox that is on becomes one area light: same place, size, colour and power", () => {
    let checked = 0;
    for (const [name, doc] of setups) {
      const plan = renderPlan(doc, "noir");
      const on = LIGHT_IDS.filter((id) => doc.lights[id].on && doc.lights[id].intensity > 0);
      assert.deepEqual(plan.lights.map((l) => l.id), on, name);
      for (const l of plan.lights) {
        const d = doc.lights[l.id];
        const [w, h] = panelDims(d.shape, d.size);
        // the panel's centre: 6 cm in front of the light's position, on the line to the subject
        const to = [0 - d.pos[0], SUBJECT_Y - d.pos[1], 0 - d.pos[2]];
        const n = Math.hypot(to[0], to[1], to[2]);
        const moved = Math.hypot(l.position[0] - d.pos[0], l.position[1] - d.pos[1], l.position[2] - d.pos[2]);
        assert.ok(near(moved, 0.06, 1e-9), `${name} ${l.id}: ${moved} from its position`);
        const along = ((l.position[0] - d.pos[0]) * to[0] + (l.position[1] - d.pos[1]) * to[1] + (l.position[2] - d.pos[2]) * to[2]) / n;
        assert.ok(near(along, 0.06, 1e-9), `${name} ${l.id}: toward the subject`);
        assert.deepEqual(l.target, [0, SUBJECT_Y, 0]);
        assert.equal(l.shape, d.shape);
        assert.equal(l.circular, d.shape === "octa");
        assert.equal(l.width, w);
        assert.equal(l.height, d.shape === "octa" ? w : h);
        assert.equal(l.intensity, d.intensity);
        assert.equal(l.kelvin, d.temp);
        const c = kelvinToColor(d.temp);
        assert.deepEqual(l.color, [c.r, c.g, c.b]);
        checked++;
      }
    }
    assert.ok(checked >= 18, `${checked} lights checked`);
  });

  it("follows every change to a light", () => {
    const base = defaultDoc();
    const key = (d: StudioDoc) => renderPlan(d, "noir").lights.find((l) => l.id === "key");
    // moved
    const moved = run(base, { type: "moveLight", id: "key", x: -4, z: 1 });
    assert.ok(Math.hypot(key(moved)!.position[0] - -4, key(moved)!.position[2] - 1) < 0.061);
    // raised, resized, reshaped, recoloured, turned up
    const changed = run(base, { type: "setLight", id: "key", patch: { y: 3.1, size: 1.2, shape: "octa", temp: 3200, intensity: 22 } });
    const k = key(changed)!;
    assert.ok(Math.abs(k.position[1] - 3.1) < 0.061);
    assert.deepEqual([k.width, k.height, k.circular, k.kelvin, k.intensity], [1.2, 1.2, true, 3200, 22]);
    // switched off, or turned down to nothing: not in the Render
    assert.equal(key(run(base, { type: "setLight", id: "key", patch: { on: false } })), undefined);
    assert.equal(key(run(base, { type: "setLight", id: "key", patch: { intensity: 0 } })), undefined);
    assert.equal(renderPlan(run(base, ...LIGHT_IDS.map((id) => ({ type: "setLight", id, patch: { on: false } }) as Command)), "noir").lights.length, 0);
  });

  it("the camera is the shot's: position, aim, lens, aperture and focus, for every shot and product", () => {
    let checked = 0;
    for (const product of PRESET_IDS)
      for (const shot of SHOTS) {
        const doc = run(defaultDoc(), { type: "setProduct", id: product }, { type: "goShot", shot: shot.key });
        const pose = doc.camera.pose;
        const c = renderPlan(doc, "noir").camera;
        assert.deepEqual(c.position, poseToPos(pose), `${product} ${shot.key}`);
        assert.deepEqual(c.target, [0, pose.ty, 0]);
        assert.equal(c.focalMm, pose.focal);
        assert.equal(c.fStop, pose.aperture);
        // the viewfinder's part of a 24 mm-high sensor behind that lens
        assert.ok(near(c.fovDeg, (2 * Math.atan((VIEWFINDER_SHARE * 12) / pose.focal) * 180) / Math.PI, 1e-9));
        assert.equal(c.focusDistance, focusDistance(pose, frameOf(productOf(doc.subject)).focus));
        // the lens opening, at the set's scale
        assert.ok(near(c.apertureMm, (SET_SCALE * pose.focal) / pose.aperture, 1e-9));
        checked++;
      }
    assert.equal(checked, 18);
    // a hand-set pose carries over too
    const hand = run(defaultDoc(), { type: "setPose", patch: { az: -40, h: 2.2, dist: 3.4, focal: 85, aperture: 11 } });
    const c = renderPlan(hand, "noir").camera;
    assert.deepEqual(c.position, poseToPos(hand.camera.pose));
    assert.deepEqual([c.focalMm, c.fStop], [85, 11]);
  });

  it("the framing, the exposure, the backdrop and the mood's fill carry over", () => {
    for (const aspect of Object.keys(ASPECTS) as (keyof typeof ASPECTS)[]) {
      const p = renderPlan(run(defaultDoc(), { type: "setAspect", aspect }), "noir");
      assert.equal(p.camera.aspect, ASPECTS[aspect]);
      assert.equal(Math.max(p.width, p.height), RENDER_LONG_SIDE, "the same size on any window");
      assert.ok(Math.abs(p.width / p.height - ASPECTS[aspect]) < 0.002);
    }
    assert.equal(renderPlan(run(defaultDoc(), { type: "setExposure", ev: 1 }), "noir").exposure, 2);
    assert.equal(renderPlan(run(defaultDoc(), { type: "setExposure", ev: -1.5 }), "noir").exposure, 2 ** -1.5);
    const paper = renderPlan(run(defaultDoc(), { type: "setBackdrop", color: "#f1efea" }), "noir");
    assert.deepEqual(paper.objects.find((o) => o.role === "backdrop"), { role: "backdrop", color: "#f1efea" });
    for (const mood of MOODS) {
      const p = renderPlan(defaultDoc(), mood);
      assert.deepEqual(p.fill, MOOD_SPECS[mood].fill);
      assert.equal(p.background, MOOD_SPECS[mood].background);
    }
    // the viewfinder's share of the window is the framing
    assert.ok(renderPlan(defaultDoc(), "noir", { frameShare: 0.6 }).camera.fovDeg < renderPlan(defaultDoc(), "noir").camera.fovDeg);
  });

  it("asks for the standard still, never more than the cap, and enough bounces for a cut stone", () => {
    assert.deepEqual(renderPlan(defaultDoc(), "noir").samples, { target: 128, cap: 256 });
    assert.equal(renderPlan(defaultDoc(), "noir", { target: 9999 }).samples.target, 256);
    assert.equal(renderPlan(defaultDoc(), "noir").bounces, TRACED_BOUNCES.standard);
    assert.equal(renderPlan(run(defaultDoc(), { type: "setProduct", id: "ring" }), "noir").bounces, TRACED_BOUNCES.gem);
    assert.ok(TRACED_BOUNCES.gem >= 24);
  });
});

describe("the set only: no room, no flag, no photographer", () => {
  it("every plan holds the product, its turntable and the backdrop, plus props and cards when they are out, and nothing else", () => {
    let plans = 0;
    for (const mood of MOODS)
      for (const product of PRESET_IDS)
        for (const shot of SHOTS)
          for (const props of [true, false])
            for (const cards of [true, false]) {
              const doc = run(defaultDoc(), { type: "setProduct", id: product }, { type: "goShot", shot: shot.key }, { type: "setSet", patch: { props, cards } });
              const plan = renderPlan(doc, mood);
              const roles = plan.objects.map((o) => o.role);
              for (const r of roles) assert.ok((PLAN_ROLES as readonly string[]).includes(r), r);
              const count = (r: string) => roles.filter((x) => x === r).length;
              assert.deepEqual([count("product"), count("turntable"), count("backdrop"), count("prop"), count("card")], [1, 1, 1, props ? 3 : 0, cards ? 2 : 0], `${mood} ${product} ${shot.key}`);
              // nothing in the plan is, or is coloured like, a flag, the room or the photographer
              const text = JSON.stringify(plan).toLowerCase();
              for (const word of ["flag", "room", "wall", "photographer", "crew", "lightmap"]) assert.ok(!text.includes(word), `${word} in the plan`);
              for (const c of [GHANA_FLAG.red, GHANA_FLAG.gold, GHANA_FLAG.green, US_FLAG.red, US_FLAG.blue]) assert.ok(!text.includes(c.toLowerCase()), `flag colour ${c} in the plan`);
              plans++;
            }
    assert.equal(plans, 2 * 3 * 6 * 4);
    assert.deepEqual([...PLAN_ROLES], ["product", "turntable", "backdrop", "prop", "card"]);
  });

  it("the Render's code cannot reach the room, the flags or the photographer, and is given no live scene", () => {
    const root = path.resolve(process.cwd(), "src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = path.join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(f) && !/\.test\.ts$/.test(f)) files.push(p);
      }
    };
    walk(path.join(root, "studio", "render"));
    walk(path.join(root, "components", "render"));
    assert.ok(files.length >= 6, `${files.length} files`);
    // what each file imports, by module path
    const forbidden = /(^|\/)(flag|flagGeometry|identity|room|roomLight|set|subject|softbox|envmap|batch|crew\/[^"']*|bake\/[^"']*|walk\/[^"']*|perf\/[^"']*)$/;
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
        const spec = m[1] ?? m[2];
        assert.ok(!forbidden.test(spec), `${path.relative(root, file)} imports ${spec}`);
      }
      // nothing takes meshes out of a scene that is already on screen
      assert.ok(!/getObjectByName|useThree|\.traverseVisible\(/.test(src), `${path.relative(root, file)} reads a live scene`);
    }
    // the builder's only inputs are the plan and the tracer's own camera and light classes
    const builder = readFileSync(path.join(root, "studio", "render", "tracedSet.ts"), "utf8");
    assert.match(builder, /export function buildTracedSet\(plan: RenderPlan, parts: TracerParts\): TracedSet/);
  });

  it("the live studio loads the Render only when it is asked for, and never scores it", () => {
    const scene = readFileSync(path.resolve(process.cwd(), "src/components/StudioScene.tsx"), "utf8");
    // one lazy import of the dialog; no static import of the tracer, the plan or the traced set
    assert.match(scene, /const RenderDialog = lazy\(\(\) => import\("\.\/render\/RenderDialog"\)\)/);
    for (const m of scene.matchAll(/^import .* from "([^"]+)";$/gm)) {
      assert.ok(!/three-gpu-pathtracer|three\/webgpu|render\/(session|tracedSet|productParts|plan)$|render\/RenderDialog$/.test(m[1]), `StudioScene statically imports ${m[1]}`);
    }
    // the Render's files know nothing of the analyser or the review
    for (const f of ["src/components/render/RenderDialog.tsx", "src/studio/render/session.ts", "src/studio/render/tracedSet.ts", "src/studio/render/plan.ts", "src/studio/render/rules.ts"]) {
      const src = readFileSync(path.resolve(process.cwd(), f), "utf8");
      assert.ok(!/play\/analyse|play\/masks|scoreFromReview|ReviewDialog|analyse\(/.test(src), `${f} touches scoring`);
    }
  });
});

describe("traced counterparts in the material library", () => {
  const ok = (d: TracedDef, what: string) => {
    assert.ok(d.color === null || /^#[0-9a-f]{6}$/i.test(d.color), `${what}: colour ${d.color}`);
    assert.ok(d.roughness >= 0 && d.roughness <= 1 && d.metalness >= 0 && d.metalness <= 1, `${what}: finish`);
    assert.ok(d.transmission === undefined || (d.transmission >= 0 && d.transmission <= 1), `${what}: transmission`);
    assert.ok(d.ior === undefined || (d.ior >= 1 && d.ior <= 3), `${what}: index`);
    assert.ok(d.thickness === undefined || d.thickness >= 0, `${what}: thickness`);
    // no clear coat on any traced surface (it renders black on a freshly compiled WebGL tracer)
    assert.ok(!("clearcoat" in d), `${what}: clear coat`);
  };

  it("every class and every entry has one", () => {
    const seen: Record<string, number> = {};
    const add = (cls: string, d: TracedDef, name: string) => {
      ok(d, `${cls} ${name}`);
      seen[cls] = (seen[cls] ?? 0) + 1;
    };
    for (const k of Object.keys(METALS) as (keyof typeof METALS)[]) add("metal", tracedMetal(k), k);
    for (const k of Object.keys(GLASSES) as (keyof typeof GLASSES)[]) add("glass", tracedGlass(k, "#cfe8e4"), k);
    for (const k of Object.keys(PLASTICS) as (keyof typeof PLASTICS)[]) add("plastic", tracedPlastic(k), k);
    add("matte", tracedMatte("#16324a"), "matte");
    add("paper", tracedPaper(), "paper");
    for (const k of Object.keys(FABRICS) as (keyof typeof FABRICS)[]) add("fabric", tracedFabric(k), k);
    for (const k of Object.keys(GEM_DEFS) as (keyof typeof GEM_DEFS)[]) add("gem", tracedGem(k), k);
    // one for each class in the library, and as many entries as the library lists
    for (const [cls, names] of Object.entries(MATERIAL_LIBRARY)) assert.equal(seen[cls], names.length, cls);
    // and the surfaces a picture product can be given
    for (const k of Object.keys(PICTURE_SURFACES) as (keyof typeof PICTURE_SURFACES)[]) ok(tracedPicture(k), `picture ${k}`);
    for (const [name, d] of Object.entries(TRACED_SET)) ok(d, `set ${name}`);
  });

  it("keeps the live numbers where the surface is real", () => {
    assert.deepEqual(tracedMetal("gold"), { color: METALS.gold.color, roughness: METALS.gold.roughness, metalness: 1 });
    assert.equal(tracedPlastic("liquid", "#225588").color, "#225588");
    assert.equal(tracedFabric("leather", "#101010").color, "#101010");
    assert.equal(tracedMatte("#16324a").roughness, 0.55);
    assert.equal(tracedPaper().color, null, "the print is the colour");
  });

  it("is the physical thing where the live look is a trick", () => {
    // glass: a thin wall that light passes straight through, tinted a little
    const glass = tracedGlass("bottle", "#00ff00");
    assert.deepEqual([glass.transmission, glass.thickness, glass.ior, glass.doubleSided], [1, 0, 1.5, true]);
    assert.notEqual(glass.color, "#ffffff");
    assert.equal(tracedGlass("bottle").color, "#ffffff");
    // a coated watch crystal reflects weakly
    assert.ok(tracedGlass("crystal").specularIntensity! < 0.5);
    // a gem: a solid that refracts at its true index (the live view stops at 2.33)
    const diamond = tracedGem("diamond");
    assert.deepEqual([diamond.transmission, diamond.ior, diamond.attenuationDistance], [1, 2.42, Infinity]);
    assert.ok(diamond.thickness! > 0);
    const ruby = tracedGem("ruby");
    assert.equal(ruby.attenuationColor, GEM_DEFS.ruby.color);
    assert.ok(Number.isFinite(ruby.attenuationDistance));
    // a see-through picture lets light through; the others do not
    assert.ok(tracedPicture("glass").transmission! > 0);
    assert.equal(tracedPicture("metal").transmission, undefined);
  });
});

describe("traced surfaces face outward", () => {
  // The WebGPU tracer shades both sides of a surface, so a part wound inside out is lit from behind
  // and traces black (the watch strap did). A closed part that faces outward encloses a positive volume.
  const strap = () => {
    const s = strapMesh();
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(s.positions, 3));
    g.setIndex(s.indices);
    g.computeVertexNormals();
    return g;
  };

  it("knows a part that faces outward from one that does not", () => {
    assert.ok(signedVolume(new BoxGeometry(2, 3, 4)) > 0);
    assert.ok(near(signedVolume(new BoxGeometry(2, 3, 4)), 24, 1e-9));
  });

  it("the watch strap is closed and faces outward in the live view and the Render alike", () => {
    const g = strap();
    const before = signedVolume(g);
    assert.ok(before > 0, "the strap, with its two ends, encloses a positive volume");
    // turning every triangle round negates the volume, and a second turn puts it back: nothing is lost
    faceOutward(g);
    assert.ok(near(signedVolume(g), -before, 1e-6 * Math.abs(before)));
    faceOutward(g);
    assert.ok(near(signedVolume(g), before, 1e-6 * Math.abs(before)));
  });

  it("productParts turns the strap only when it faces inward", () => {
    const src = readFileSync(path.join(process.cwd(), "src/studio/render/productParts.ts"), "utf8");
    assert.match(src, /if \(signedVolume\(g\.strap\) < 0\) faceOutward\(g\.strap\)/);
  });
});

describe("a Render in the Journal", () => {
  const PNG = new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13)], { type: "image/png" });
  const JPG = new Blob([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 16)], { type: "image/jpeg" });
  const info: RenderInfo = { tracer: "webgpu", samples: 128, target: 128, stopped: false };
  const entry = (over: Partial<JournalEntry> = {}): JournalEntry => ({ id: "0123456789abcdef", savedAt: "2026-11-29T10:00:00.000Z", width: 819, height: 1024, png: PNG, thumb: JPG, doc: defaultDoc(), score: null, render: info, ...over });

  it("is kept with its label's facts and reads back as stored", () => {
    const e = entry();
    assert.deepEqual(validateEntry(e.id, toRecord(e)), e);
    const cut = entry({ render: { tracer: "webgl", samples: 37, target: 128, stopped: true } });
    assert.deepEqual(validateEntry(cut.id, toRecord(cut))?.render, cut.render);
  });

  it("a shot kept before Renders existed is still a shot, not a Render", () => {
    const old = toRecord(entry({ render: null })) as Record<string, unknown>;
    delete old.render;
    assert.equal(validateEntry("0123456789abcdef", old)?.render, null);
  });

  it("is never scored, and a damaged Render note is left out", () => {
    const r = () => toRecord(entry()) as Record<string, unknown>;
    const score = { briefId: "catalogue", briefTitle: "Catalogue white", overall: 70, stars: 3, metrics: [] };
    const bad: [string, unknown][] = [
      ["a Render with a score", { ...r(), score }],
      ["an unknown tracer", { ...r(), render: { ...info, tracer: "cpu" } }],
      ["more samples than the cap", { ...r(), render: { ...info, samples: 4096 } }],
      ["a target above the cap", { ...r(), render: { ...info, target: 1024 } }],
      ["no stopped flag", { ...r(), render: { tracer: "webgpu", samples: 128, target: 128 } }],
      ["not an object", { ...r(), render: "yes" }],
    ];
    for (const [what, rec] of bad) assert.equal(validateEntry("0123456789abcdef", rec), null, what);
  });

  it("is exported under a name that says it is a Render", () => {
    assert.equal(exportName(entry()), "journal-render-path-traced-set-only-128spp-webgpu-2026-11-29-10-00-00.png");
    assert.equal(exportName(entry({ render: null })), "journal-sandbox-2026-11-29-10-00-00.png");
  });
});
