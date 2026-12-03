/**
 * Video tests (PRD-007, ADR-014). Run with `npm test`.
 *
 * The plan: sizes, codec levels and bitrates a browser will accept, a turntable that loops without
 * a repeated frame, exact frame times, a viewfinder-matched look, an honest file name. And the
 * boundaries: the encoder loads only on demand, nothing is uploaded, a recording never touches the
 * setup, the share link, the analyser or the Journal, and the file writer is in the assets register.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { ASPECTS, type Aspect } from "../doc";
import {
  avcLevels,
  BITS_PER_PIXEL,
  DOF_RESOLUTION,
  FRAME_RATES,
  frameTime,
  recordingLook,
  TURN_SECONDS,
  turntableAngle,
  turntableFrames,
  VIDEO_SIZES,
  videoBitrate,
  videoDims,
  videoFileName,
  viewOffset,
  vignetteAt,
  VIGNETTE,
  type Viewfinder,
} from "./plan";
import { VIDEO_SOFTWARE_CREDIT } from "./credit";

const root = process.cwd();
const read = (...p: string[]) => readFileSync(path.join(root, ...p), "utf8");
const ASPECT_KEYS = Object.keys(ASPECTS) as Aspect[];

describe("video: sizes, codec and bitrate", () => {
  it("names a size by its short side, keeps the aspect, and makes both sides even (4:2:0)", () => {
    for (const a of ASPECT_KEYS)
      for (const s of VIDEO_SIZES) {
        const { width, height } = videoDims(a, s);
        assert.equal(width % 2, 0);
        assert.equal(height % 2, 0);
        assert.equal(Math.min(width, height), Number(s.replace("p", "")));
        assert.ok(Math.abs(width / height / ASPECTS[a] - 1) < 0.005, `${a} ${s}: ${width} × ${height}`);
      }
    assert.deepEqual(videoDims("16:9", "1080p"), { width: 1920, height: 1080 });
    assert.deepEqual(videoDims("16:9", "2160p"), { width: 3840, height: 2160 });
    assert.deepEqual(videoDims("4:5", "1080p"), { width: 1080, height: 1350 });
  });

  it("finds an H.264 level for every size and rate, within the level's limits", () => {
    for (const a of ASPECT_KEYS)
      for (const s of VIDEO_SIZES)
        for (const fps of FRAME_RATES) {
          const { width, height } = videoDims(a, s);
          const levels = avcLevels(width, height, fps);
          assert.ok(levels.length > 0, `${a} ${s} ${fps}`);
          assert.match(levels[0].codec, /^avc1\.6400[0-9a-f]{2}$/);
          const br = videoBitrate(width, height, fps, levels[0].maxBitrate);
          assert.ok(br > 0 && br <= levels[0].maxBitrate, `${a} ${s} ${fps}: ${br}`);
        }
    const first = (w: number, h: number, fps: number) => avcLevels(w, h, fps)[0].level;
    assert.equal(first(1920, 1080, 30), "4.0");
    assert.equal(first(1920, 1080, 60), "4.2");
    assert.equal(first(3840, 2160, 30), "5.1");
    // the level Mediabunny asked for on its own (5.1) allows only about 32 fps at this size (ADR-014, measured)
    assert.equal(first(3840, 2160, 60), "5.2");
  });

  it("asks for about YouTube's recommended bitrates", () => {
    assert.equal(BITS_PER_PIXEL, 0.15);
    const mbps = (w: number, h: number, fps: number) => videoBitrate(w, h, fps) / 1e6;
    assert.ok(Math.abs(mbps(1920, 1080, 30) - 9.33) < 0.01);
    assert.ok(mbps(3840, 2160, 30) > 35 && mbps(3840, 2160, 30) < 45);
    assert.ok(videoBitrate(3840, 2160, 60, 25e6) <= 0.9 * 25e6, "capped under the level's limit");
  });
});

describe("video: the turntable's frames", () => {
  it("makes one whole turn that loops: frame N would be frame 0 again, and is not drawn", () => {
    for (const fps of FRAME_RATES)
      for (const seconds of TURN_SECONDS) {
        const n = turntableFrames({ fps, seconds });
        assert.equal(n, fps * seconds);
        const start = 1.234;
        assert.equal(turntableAngle(start, 0, n), start);
        assert.ok(Math.abs(turntableAngle(start, n, n) - start - 2 * Math.PI) < 1e-12);
        // every step is the same and no two frames share an angle
        const step = turntableAngle(0, 1, n);
        for (let i = 1; i < n; i++) assert.ok(Math.abs(turntableAngle(0, i, n) - turntableAngle(0, i - 1, n) - step) < 1e-12);
        assert.ok(turntableAngle(start, n - 1, n) < start + 2 * Math.PI);
      }
  });

  it("gives every frame its exact time: no drift, nothing skipped", () => {
    for (const fps of FRAME_RATES) {
      for (let i = 0; i < 16 * fps; i++) assert.equal(frameTime(i, fps), i / fps);
      assert.equal(frameTime(16 * fps, fps), 16);
    }
  });
});

describe("video: it looks like the viewfinder", () => {
  // a 1280 × 800 window at 1.5×, a 16:9 viewfinder limited by the window's width (StudioScene's rule)
  const v: Viewfinder = { canvas: { width: 1280, height: 800 }, frame: { left: 90, top: 90.5, width: 1100.8, height: 619.2 }, dpr: 1.5 };

  it("draws only the viewfinder's part of the camera's view", () => {
    assert.deepEqual(viewOffset(v), [1280, 800, 90, 90.5, 1100.8, 619.2]);
  });

  it("at the viewfinder's own resolution, changes nothing", () => {
    const same: Viewfinder = { canvas: { width: 1000, height: 600 }, frame: { left: 0, top: 0, width: 1000, height: 600 }, dpr: 1 };
    const look = recordingLook(same, { width: 1000, height: 600 });
    assert.equal(look.scale, 1);
    assert.equal(look.dofResolutionScale, DOF_RESOLUTION);
    assert.equal(look.bloomLevels, 8);
    assert.ok(Math.abs(look.vignetteDarkness - VIGNETTE.darkness) < 1e-12);
  });

  it("at 4K, blurs at the viewfinder's resolution and spreads the glow one level further", () => {
    const look = recordingLook(v, { width: 3840, height: 2160 });
    assert.ok(Math.abs(look.scale - 2160 / (619.2 * 1.5)) < 1e-9);
    // depth of field's buffer has as many rows over the frame as the viewfinder's had
    assert.ok(Math.abs(look.dofResolutionScale * 2160 - DOF_RESOLUTION * 619.2 * 1.5) < 1e-6);
    assert.equal(look.bloomLevels, 9);
  });

  it("darkens the video's corners as much as a still's", () => {
    const look = recordingLook(v, { width: 1920, height: 1080 });
    const sx = v.frame.width / v.canvas.width, sy = v.frame.height / v.canvas.height;
    const still = vignetteAt(Math.hypot(sx / 2, sy / 2), VIGNETTE.darkness);
    const video = vignetteAt(Math.hypot(0.5, 0.5), look.vignetteDarkness);
    assert.ok(Math.abs(still - video) < 1e-9, `still ${still}, video ${video}`);
    // and the centre is untouched in both
    assert.equal(vignetteAt(0, look.vignetteDarkness), 1);
  });
});

describe("video: the file's name", () => {
  it("says what it is, from the setup only", () => {
    assert.equal(videoFileName({ product: "Bottle", aspect: "16:9", size: "2160p", fps: 60, seconds: 8 }), "video-turntable-bottle-16x9-2160p-60fps-8s.mp4");
    assert.equal(videoFileName({ product: "  Gold ring ", aspect: "4:5", size: "1080p", fps: 30, seconds: 12 }), "video-turntable-gold-ring-4x5-1080p-30fps-12s.mp4");
    assert.match(videoFileName({ product: "Écrin / ≠ test", aspect: "1:1", size: "1440p", fps: 30, seconds: 6 }), /^video-turntable-[a-z0-9-]+-1x1-1440p-30fps-6s\.mp4$/);
  });
});

describe("video: boundaries", () => {
  const files = (dir: string) => readdirSync(path.join(root, dir)).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts")).map((f) => path.join(dir, f));
  const videoFiles = [...files("src/studio/video"), ...files("src/components/video")];
  const all = (dir: string): string[] =>
    readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));

  it("loads the encoder and the file writer only when Record is pressed", () => {
    // Mediabunny's code is imported only by the recorder, the file saver and the editor's media and
    // export modules, all reached only through import() (a type-only import is erased)
    const MAY = [/video\/recorder\.ts$/, /video\/save\.ts$/, /edit\/media\.ts$/, /edit\/exporter\.ts$/];
    for (const f of all("src")) {
      if (MAY.some((r) => r.test(f))) continue;
      for (const m of read(f).matchAll(/^import\s+(type\s+)?[^;]*from\s+["']mediabunny["']/gm)) assert.ok(m[1], `${f} imports Mediabunny's code`);
      assert.doesNotMatch(read(f), /import\(["']mediabunny["']\)/, f);
    }
    // the recorder is reached only through import() (a type-only import is erased)
    for (const f of all("src")) {
      const src = read(f);
      for (const m of src.matchAll(/^import\s+(type\s+)?[^;]*from\s+["'][^"']*video\/recorder["']/gm)) assert.ok(m[1], `${f} imports the recorder statically`);
    }
    const scene = read("src/components/StudioScene.tsx");
    assert.match(scene, /await import\("@\/studio\/video\/recorder"\)/);
    assert.match(scene, /const VideoDialog = lazy\(\(\) => import\("\.\/video\/VideoDialog"\)\);/);
    assert.doesNotMatch(scene, /^import VideoDialog/m);
  });

  it("sends nothing anywhere", () => {
    for (const f of videoFiles) assert.doesNotMatch(read(f), /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|https?:\/\//, f);
  });

  it("never changes the setup, and never reaches the share link, the analyser, the Journal, a flag or the photographer", () => {
    for (const f of videoFiles) {
      const src = read(f);
      assert.doesNotMatch(src, /\.dispatch\(|store\.replace\(/, `${f} changes the setup`);
      // the studio's play modules are the analyser, briefs and the Journal (the dialog's frame, components/play/PlayUI, is only UI)
      assert.doesNotMatch(src, /from\s+["'](?:@\/studio\/|\.\.\/)(?:share|play\/|gallery\/|flag|crew\/|render\/|walk\/)[^"']*["']/, `${f} imports something a video must not reach`);
    }
  });

  it("credits the file writer where people can see it, with its licence and where its source is (MPL-2.0 §3.2)", () => {
    for (const w of ["Mediabunny", "Mozilla Public License 2.0", "github.com/Vanilagy/mediabunny"]) assert.ok(VIDEO_SOFTWARE_CREDIT.includes(w), w);
    assert.match(read("src/components/PrivacyNote.tsx"), /\{VIDEO_SOFTWARE_CREDIT\}/);
  });

  it("records the file writer in the assets register, pinned to the version recorded", () => {
    const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
    const v = pkg.dependencies.mediabunny;
    assert.match(v, /^\d+\.\d+\.\d+$/, "pinned to one version");
    const assets = read("ASSETS.md");
    assert.ok(assets.includes(`Mediabunny ${v}`), "ASSETS.md names the version");
    assert.match(assets, /MPL-2\.0/);
  });
});
