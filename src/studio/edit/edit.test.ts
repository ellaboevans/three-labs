/**
 * Video editor tests (PRD-008, ADR-015). Run with `npm test`.
 *
 * The edit document: trims, splits, moves and deletes that keep their limits, music and titles,
 * undo, and strict reading back. The project file: a round trip, and refusing anything damaged or
 * tampered with. The music's one gain curve, the titles' fades, the frame's fit. And the
 * boundaries: the editor loads only when opened, sends nothing anywhere, never touches the scene
 * document, and its fonts are recorded and served by this site.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  applyEdit,
  clipDuration,
  clipFade,
  exportSize,
  layersAt,
  newClip,
  titleRows,
  transitionInto,
  cleanName,
  clipStarts,
  commit,
  EDIT_HISTORY_LIMIT,
  EDIT_LIMITS,
  editFileName,
  emptyProject,
  gainAt,
  historyOf,
  locate,
  musicGain,
  outputFrame,
  redo,
  titleAlpha,
  totalLength,
  undo,
  validateProject,
  copyItems,
  clipboardMedia,
  clipSeams,
  IDENTITY,
  keyIndexAt,
  keyOnTimeline,
  STICKERS,
  transformAt,
  transformOf,
  type AudioMedia,
  type ImageMedia,
  type Keyframe,
  type EditProject,
  type VideoMedia,
} from "./project";
import { PROJECT_MAGIC, readProjectFile, sha256Hex, writeProjectFile } from "./container";
import { clipFilter, drawFrame, fitContain, fitCover, LOOK_FILTER, LOOK_NAME, LOOK_WASH, motionAt, MOTION_SCALE, overlaySize, pickBox, titleFontPx } from "./compose";
import { CLIP_AMOUNTS, clipLocal, clipSrc, hasEffects, LOOKS, MOTIONS, RAMPS, rampAt, rampInverse, rampSpeed, soundParts, TITLE_ANIMS, titlePose, TRANSITIONS, type Template } from "./project";
import { GifWriter, gifDelay, indexFrame, lzw, palette } from "./gif";
import { TEMPLATES } from "./templates";
import { PREVIEW_ALL_MAX } from "./preview";
import { drawSticker, STICKER_DEFS } from "./stickers";
import { EDITOR_FONTS, EDITOR_LOGOS, EDITOR_MUSIC, EDITOR_PRIVACY } from "./credit";
import { clearIncoming, EDITOR_PATH, handOver, peekIncoming } from "./handoff";
import { formatTime, rulerSteps, timecode } from "./timecode";
import { dropKind } from "./dropped";
import { STICKER_GROUPS } from "./stickers";
import { previewPlan, PREVIEW_FADE_TAIL, PREVIEW_LEAD, PREVIEW_MOTION_MAX } from "./preview";

const root = process.cwd();
const read = (...p: string[]) => readFileSync(path.join(root, ...p), "utf8");
const hex = (s: string) => createHash("sha256").update(s).digest("hex");

const A = hex("recording A"), B = hex("recording B"), SONG = hex("song");
const vA: VideoMedia = { kind: "video", name: "turntable-a.mp4", bytes: 11, duration: 6, width: 1920, height: 1080, fps: 30 };
const vB: VideoMedia = { kind: "video", name: "turntable-b.mp4", bytes: 11, duration: 8, width: 1080, height: 1350, fps: 30 };
const song: AudioMedia = { kind: "audio", name: "song.mp3", bytes: 4, duration: 30 };

function twoClips(): EditProject {
  let p = applyEdit(emptyProject(), { type: "addClip", media: A, info: vA });
  p = applyEdit(p, { type: "addClip", media: B, info: vB });
  return p;
}

describe("edit: the timeline", () => {
  it("puts clips one after another; the first sets the frame", () => {
    const p = twoClips();
    assert.equal(totalLength(p), 14);
    assert.deepEqual(clipStarts(p), [0, 6]);
    assert.deepEqual(outputFrame(p), { width: 1920, height: 1080, fps: 30 });
    assert.equal(locate(p, 0)?.index, 0);
    assert.equal(locate(p, 5.99)?.index, 0);
    const hit = locate(p, 7.5)!;
    assert.equal(hit.index, 1);
    assert.ok(Math.abs(hit.src - 1.5) < 1e-9);
    assert.equal(locate(p, 14), null);
    assert.equal(outputFrame(emptyProject()), null);
  });

  it("trims on whole frames, within the recording, never shorter than the shortest clip", () => {
    let p = twoClips();
    const id = p.clips[0].id;
    p = applyEdit(p, { type: "trim", id, in: 1.01, out: 4.49 });
    assert.deepEqual([p.clips[0].in, p.clips[0].out], [1, 4.5]);
    p = applyEdit(p, { type: "trim", id, in: -3, out: 99 });
    assert.deepEqual([p.clips[0].in, p.clips[0].out], [0, 6]);
    // pulling the start past the end stops a clip's minimum short of it
    p = applyEdit(p, { type: "trim", id, in: 5.95, out: 6 });
    assert.ok(Math.abs(p.clips[0].out - p.clips[0].in - EDIT_LIMITS.minClip) < 1e-9);
    assert.equal(applyEdit(p, { type: "trim", id: 999, in: 0, out: 1 }), p, "an unknown clip changes nothing");
  });

  it("splits the clip under the playhead in two, and not within a minimum of its edges", () => {
    let p = twoClips();
    p = applyEdit(p, { type: "split", at: 2 });
    assert.equal(p.clips.length, 3);
    assert.deepEqual(p.clips.map((c) => [c.media, c.in, c.out]), [[A, 0, 2], [A, 2, 6], [B, 0, 8]]);
    assert.equal(totalLength(p), 14, "a split does not change the length");
    assert.notEqual(p.clips[0].id, p.clips[1].id);
    assert.equal(applyEdit(p, { type: "split", at: 2.05 }), p, "too near an edge");
    assert.equal(applyEdit(p, { type: "split", at: 14 }), p, "past the end");
  });

  it("moves and deletes clips; deleting the last use of a recording drops it from the project", () => {
    let p = twoClips();
    const [a, b] = p.clips;
    p = applyEdit(p, { type: "moveClip", id: b.id, to: 0 });
    assert.deepEqual(p.clips.map((c) => c.id), [b.id, a.id]);
    assert.deepEqual(outputFrame(p), { width: 1080, height: 1350, fps: 30 }, "the new first clip sets the frame");
    p = applyEdit(p, { type: "removeClip", id: b.id });
    assert.deepEqual(Object.keys(p.media), [A]);
    // a split recording stays while one part is left
    p = applyEdit(p, { type: "split", at: 3 });
    p = applyEdit(p, { type: "removeClip", id: p.clips[0].id });
    assert.deepEqual(Object.keys(p.media), [A]);
  });

  it("keeps to its limits: clips, length, media", () => {
    let p = emptyProject();
    const long: VideoMedia = { ...vA, duration: 590 };
    p = applyEdit(p, { type: "addClip", media: A, info: long });
    assert.equal(applyEdit(p, { type: "addClip", media: B, info: { ...vB, duration: 11 } }), p, "over 10 minutes");
    let q = emptyProject();
    for (let i = 0; i < EDIT_LIMITS.clips + 5; i++) q = applyEdit(q, { type: "addClip", media: A, info: { ...vA, duration: 1 } });
    assert.equal(q.clips.length, EDIT_LIMITS.clips);
  });
});

describe("edit: music and titles", () => {
  it("sets, adjusts within range, and removes the music", () => {
    let p = applyEdit(twoClips(), { type: "setMusic", media: SONG, info: song });
    assert.equal(p.music?.media, SONG);
    p = applyEdit(p, { type: "music", patch: { volume: 7, fadeIn: -1, fadeOut: 99, offset: 999 } });
    assert.deepEqual([p.music!.volume, p.music!.fadeIn, p.music!.fadeOut], [1, 0, EDIT_LIMITS.fadeMax]);
    assert.ok(p.music!.offset < song.duration);
    p = applyEdit(p, { type: "removeMusic" });
    assert.equal(p.music, null);
    assert.ok(!(SONG in p.media), "the song goes with it");
  });

  it("has one gain curve for preview and export: fades in, holds, fades out; overlapping fades share the length", () => {
    const c = musicGain({ volume: 0.8, fadeIn: 1, fadeOut: 2 }, 10);
    assert.equal(gainAt(c, 0), 0);
    assert.ok(Math.abs(gainAt(c, 0.5) - 0.4) < 1e-9);
    assert.equal(gainAt(c, 5), 0.8);
    assert.ok(Math.abs(gainAt(c, 9) - 0.4) < 1e-9);
    assert.equal(gainAt(c, 10), 0);
    const short = musicGain({ volume: 1, fadeIn: 4, fadeOut: 4 }, 4);
    assert.ok(Math.abs(short[1].t - 2) < 1e-9 && Math.abs(short[2].t - 2) < 1e-9);
    assert.equal(gainAt(musicGain({ volume: 0.5, fadeIn: 0, fadeOut: 0 }, 3), 0), 0.5, "no fade: full from the start");
  });

  it("adds titles at the playhead, edits them within range, removes them", () => {
    let p = twoClips();
    p = applyEdit(p, { type: "addTitle", at: 3 });
    const t = p.titles[0];
    assert.deepEqual([t.start, t.end, t.text], [3, 5.5, "Title"]);
    p = applyEdit(p, { type: "title", id: t.id, patch: { text: "AURÉ\u0007 eau de parfum".padEnd(200, "!"), size: "l", place: "top", style: "sans" } });
    const u = p.titles[0];
    assert.equal(u.text.length, EDIT_LIMITS.titleChars);
    assert.doesNotMatch(u.text, /\u0007/);
    assert.deepEqual([u.size, u.place, u.style], ["l", "top", "sans"]);
    p = applyEdit(p, { type: "title", id: t.id, patch: { end: 1 } });
    assert.ok(p.titles[0].end - p.titles[0].start >= EDIT_LIMITS.minClip - 1e-9);
    p = applyEdit(p, { type: "removeTitle", id: t.id });
    assert.equal(p.titles.length, 0);
  });

  it("fades a title in and out over a quarter of a second", () => {
    const t = { start: 1, end: 3 };
    assert.equal(titleAlpha(t, 0.99), 0);
    assert.ok(Math.abs(titleAlpha(t, 1.125) - 0.5) < 1e-9);
    assert.equal(titleAlpha(t, 2), 1);
    assert.equal(titleAlpha(t, 3), 0);
  });
});

describe("edit: undo", () => {
  it("each change is one step; no change is no step; redo is cleared by a new change", () => {
    let h = historyOf(emptyProject());
    h = commit(h, { type: "addClip", media: A, info: vA });
    h = commit(h, { type: "split", at: 3 });
    assert.equal(h.past.length, 2);
    assert.equal(commit(h, { type: "split", at: 99 }), h);
    h = undo(h);
    assert.equal(h.present.clips.length, 1);
    h = redo(h);
    assert.equal(h.present.clips.length, 2);
    h = undo(h);
    h = commit(h, { type: "addTitle", at: 0 });
    assert.equal(h.future.length, 0);
    for (let i = 0; i < EDIT_HISTORY_LIMIT + 20; i++) h = commit(h, { type: "title", id: h.present.titles[0].id, patch: { text: `t${i}` } });
    assert.equal(h.past.length, EDIT_HISTORY_LIMIT);
  });
});

describe("edit: reading a project back", () => {
  const full = () => {
    let p = applyEdit(twoClips(), { type: "setMusic", media: SONG, info: song });
    p = applyEdit(p, { type: "addTitle", at: 1 });
    return applyEdit(p, { type: "split", at: 2 });
  };

  it("reads back exactly what it wrote, byte for byte (so a saved project is the same file each time)", () => {
    const p = full();
    assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))), p);
    assert.equal(JSON.stringify(validateProject(JSON.parse(JSON.stringify(p)))), JSON.stringify(p));
    const q = applyEdit(p, { type: "music", patch: { volume: 0.3 } });
    assert.equal(JSON.stringify(validateProject(JSON.parse(JSON.stringify(q)))), JSON.stringify(q));
  });

  it("refuses anything that is not exactly a project", () => {
    const bad = (f: (o: Record<string, unknown>) => void) => {
      const o = JSON.parse(JSON.stringify(full())) as Record<string, unknown>;
      f(o);
      return () => validateProject(o);
    };
    assert.throws(bad((o) => (o.extra = 1)), /unknown fields/);
    assert.throws(bad((o) => (o.v = 6)), /version/);
    assert.throws(bad((o) => ((o.clips as { speed: number }[])[0].speed = 9)), /out of range/);
    assert.throws(bad((o) => ((o.clips as { transition: unknown }[])[0].transition = { kind: "cross", duration: 0.5 })), /first clip/);
    assert.throws(bad((o) => ((o.clips as { look: string }[])[0].look = "sparkle")), /one of/);
    assert.throws(bad((o) => (o.frame = "2:1")), /one of/);
    assert.throws(bad((o) => ((o.media as Record<string, unknown>)["not-a-hash"] = vA)), /SHA-256/);
    assert.throws(bad((o) => ((o.clips as { out: number }[])[0].out = 99)), /out of range/);
    assert.throws(bad((o) => ((o.clips as { media: string }[])[0].media = SONG)), /no recording/);
    assert.throws(bad((o) => ((o.music as { media: string }).media = A)), /no song/);
    assert.throws(bad((o) => ((o.titles as { text: string }[])[0].text = "a\u0000b")), /control/);
    assert.throws(bad((o) => ((o.titles as { style: string }[])[0].style = "comic")), /one of/);
    assert.throws(bad((o) => (o.nextId = 1)), /out of range/);
    assert.throws(bad((o) => ((o.media as Record<string, unknown>)[hex("unused")] = vA)), /nothing uses/);
    assert.throws(bad((o) => (((o.media as Record<string, VideoMedia>)[A] as { width: number }).width = 9999)), /out of range/);
    assert.throws(() => validateProject(null), /not an object/);
  });
});

describe("edit: the project file", () => {
  const bytes: Record<string, string> = { [A]: "recording A", [B]: "recording B", [SONG]: "song" };
  const p0 = (() => {
    let p = applyEdit(emptyProject(), { type: "addClip", media: A, info: vA });
    p = applyEdit(p, { type: "addClip", media: B, info: vB });
    return applyEdit(p, { type: "setMusic", media: SONG, info: song });
  })();
  const media = async (k: string) => (bytes[k] ? new Blob([bytes[k]]) : null);

  it("keys media by the SHA-256 of their bytes", async () => {
    assert.equal(await sha256Hex(new Blob(["recording A"])), A);
  });

  it("round-trips an edit and its media", async () => {
    const file = await writeProjectFile(p0, media);
    assert.equal(new TextDecoder().decode(await file.slice(0, PROJECT_MAGIC.length).arrayBuffer()), PROJECT_MAGIC);
    const back = await readProjectFile(file);
    assert.deepEqual(back.project, p0);
    for (const [k, v] of Object.entries(bytes)) assert.equal(await back.media.get(k)!.text(), v);
  });

  it("refuses a file that is not one, is cut short, or has been changed", async () => {
    const file = await writeProjectFile(p0, media);
    const buf = new Uint8Array(await file.arrayBuffer());
    await assert.rejects(readProjectFile(new Blob(["hello world, this is not a project"])), /not a studio project/);
    await assert.rejects(readProjectFile(new Blob([buf.slice(0, buf.length - 1)])), /damaged/);
    const tampered = buf.slice();
    tampered[tampered.length - 2] ^= 0xff;
    await assert.rejects(readProjectFile(new Blob([tampered])), /does not match/);
    const longer = new Uint8Array(buf.length + 1);
    longer.set(buf);
    await assert.rejects(readProjectFile(new Blob([longer])), /not the length/);
  });

  it("carries a logo, stickers and keyframes in the file", async () => {
    const LOGO = hex("a logo");
    const all = { ...bytes, [LOGO]: "a logo" };
    let p = applyEdit(p0, { type: "addOverlay", at: 0, overlay: { kind: "image", media: LOGO, info: { kind: "image", name: "logo.png", bytes: 6, width: 64, height: 32 } } });
    p = applyEdit(p, { type: "addOverlay", at: 1, overlay: { kind: "sticker", sticker: "burst-new" } });
    p = applyEdit(p, { type: "keyframe", target: { kind: "overlay", id: p.overlays[1].id }, at: 1, op: "add" });
    const file = await writeProjectFile(p, async (k) => (all[k] ? new Blob([all[k]]) : null));
    const back = await readProjectFile(file);
    assert.deepEqual(back.project, p);
    assert.equal(await back.media.get(LOGO)!.text(), "a logo");
  });

  it("will not save a project whose media is missing or not what it recorded", async () => {
    await assert.rejects(writeProjectFile(p0, async (k) => (k === SONG ? null : media(k))), /no longer on this computer/);
    await assert.rejects(writeProjectFile(p0, async (k) => (k === A ? new Blob(["something else"]) : media(k))), /not the file/);
  });
});

describe("edit: drawing a frame", () => {
  it("fits a recording whole inside the frame, centred", () => {
    assert.deepEqual(fitContain(1920, 1080, 1920, 1080), { x: 0, y: 0, w: 1920, h: 1080 });
    const r = fitContain(1080, 1350, 1920, 1080);
    assert.ok(Math.abs(r.h - 1080) < 1e-9 && Math.abs(r.w - 864) < 1e-9 && Math.abs(r.x - 528) < 1e-9);
    const s = fitContain(1920, 1080, 1080, 1350);
    assert.ok(Math.abs(s.w - 1080) < 1e-9 && Math.abs(s.y - (1350 - 607.5) / 2) < 1e-9);
  });
  it("sizes titles by the frame's short side", () => {
    assert.equal(titleFontPx({ size: "m" }, 1920, 1080), 81);
    assert.equal(titleFontPx({ size: "m" }, 1080, 1350), 81);
  });
  it("names the file from the edit only", () => {
    assert.equal(editFileName(twoClips()), "studio-edit-1920x1080-30fps-14s.mp4");
    assert.equal(cleanName("C:\\Users\\x\\Music\\My song\u0007.mp3"), "My song.mp3");
  });
});

describe("edit: boundaries", () => {
  const files = (dir: string): string[] =>
    readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.endsWith(".test.ts") ? [path.join(dir, e.name)] : []));
  const editFiles = [...files("src/studio/edit"), ...files("src/components/edit")];

  it("loads only when the editor's page is opened", () => {
    // the page renders a small client wrapper that loads the editor in the browser only, on demand
    assert.match(read("src/app/studio/edit/page.tsx"), /import EditorClient from "@\/components\/edit\/EditorClient";/);
    const client = read("src/components/edit/EditorClient.tsx");
    assert.match(client, /dynamic\(\(\) => import\("\.\/EditorPage"\), \{ ssr: false/);
    // the wrapper imports next/dynamic and the loading screen, which has no code of the editor's:
    // the screen the studio shares, a picture's name, and its own steps (sentences, importing nothing)
    const imports = (f: string) => [...read(f).matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
    assert.deepEqual(imports("src/components/edit/EditorClient.tsx"), ["next/dynamic", "./EditorBoot"]);
    assert.deepEqual(imports("src/components/edit/EditorBoot.tsx"), ["react", "@/components/LoadingScreen", "@/components/landing/pictures", "@/studio/edit/boot"]);
    assert.doesNotMatch(read("src/studio/edit/boot.ts"), /^import /m, "edit/boot.ts imports nothing");
    assert.deepEqual([...read("src/components/edit/theme.ts").matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]), ["react"], "theme.ts imports only React's types");
    // nothing on the studio's main path imports the editor's code (a type-only import is erased)
    for (const f of [...files("src/components").filter((f) => !f.includes("/edit/")), ...files("src/studio").filter((f) => !f.includes("/edit/")), ...files("src/app")]) {
      // `edit/credit` (sentences for "Privacy and credits") and `edit/handoff` (the recording on its way) are the exceptions: no code of the editor's
      for (const m of read(f).matchAll(/^import\s+(type\s+)?[^;]*from\s+["']([^"']*(?:studio\/edit\/|\.\/edit\/|components\/edit\/)[^"']*)["']/gm)) {
        const ok = m[1] || /studio\/edit\/(credit|handoff)$/.test(m[2]) || (f === path.join("src", "app", "studio", "edit", "page.tsx") && /components\/edit\/EditorClient$/.test(m[2]));
        assert.ok(ok, `${f} imports the editor statically`);
      }
    }
    for (const f of ["src/studio/edit/credit.ts", "src/studio/edit/handoff.ts"]) assert.doesNotMatch(read(f), /^import /m, `${f} imports nothing`);
    // and the studio no longer opens it as a dialog
    assert.doesNotMatch(read("src/components/StudioScene.tsx"), /EditorDialog/);
  });

  it("sends nothing anywhere", () => {
    for (const f of editFiles) assert.doesNotMatch(read(f), /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|https?:\/\/(?!openfontlicense|scripts\.sil)/, f);
  });

  it("never touches the scene document, the share link, the analyser, the Journal, a flag or the photographer", () => {
    for (const f of editFiles) {
      const src = read(f);
      assert.doesNotMatch(src, /\.dispatch\(|store\.replace\(/, `${f} changes the setup`);
      assert.doesNotMatch(src, /from\s+["'](?:@\/studio\/|\.\.\/)(?:store|doc|share|play\/|gallery\/|flag|crew\/|render\/|walk\/)[^"']*["']/, `${f} imports something the editor must not reach`);
    }
  });

  it("checks a song's size before reading it, and every recording before using it", () => {
    const m = read("src/studio/edit/media.ts");
    assert.ok(m.indexOf("EDIT_LIMITS.musicBytes") < m.indexOf("decodeAudioData"), "the size is checked first");
    assert.ok(m.indexOf("EDIT_LIMITS.videoBytes") < m.indexOf("new Input"), "the size is checked first");
    const d = read("src/components/edit/EditorPage.tsx");
    assert.match(d, /probeRecording\(incoming\.blob/);
    assert.match(d, /probeMusic\(file/);
  });

  it("says in \"Privacy and credits\" where its files stay, what music needs, and whose typefaces the titles use", () => {
    assert.match(EDITOR_PRIVACY, /never uploaded/);
    assert.match(EDITOR_MUSIC, /rights/);
    assert.match(EDITOR_LOGOS, /yours to use/);
    for (const w of ["Geist", "Playfair Display", "SIL Open Font License"]) assert.ok(EDITOR_FONTS.includes(w), w);
    const note = read("src/components/PrivacyNote.tsx");
    for (const k of ["EDITOR_PRIVACY", "EDITOR_MUSIC", "EDITOR_LOGOS", "EDITOR_FONTS"]) assert.match(note, new RegExp(`\\{${k}\\}`));
  });

  it("draws titles in two OFL faces served by this site, recorded in the assets register", () => {
    const layout = read("src/app/layout.tsx");
    assert.match(layout, /Playfair_Display\(\{[^}]*variable: "--font-title-serif"[^}]*preload: false/);
    const assets = read("ASSETS.md");
    for (const w of ["Playfair Display", "Geist", "SIL Open Font License"]) assert.ok(assets.includes(w), w);
  });
});

describe("edit: performance (ADR-015 \"Performance pass\")", () => {
  const media = read("src/studio/edit/media.ts");
  const player = read("src/studio/edit/player.ts");
  const dialog = read("src/components/edit/EditorPage.tsx");
  const timeline = read("src/components/edit/Timeline.tsx");

  it("makes timeline pictures from keyframes only, one recording at a time, once each", () => {
    assert.match(media, /getNextKeyPacket\(p, \{ metadataOnly: true \}\)/, "keyframe times come from the file's index");
    assert.match(media, /canvasesAtTimestamps\(times\)/, "one decoder serves a whole recording");
    assert.match(media, /thumbQueue\.then\(run, run\)/, "one recording at a time");
    assert.match(media, /thumbCache\.get\(key\)/, "made once each");
    // the dialog never restarts them: its effect does not depend on the pictures it sets
    assert.match(dialog, /thumbnailsFor\(key, \(\) => store\.get\(key\)\)/);
    assert.match(dialog, /\}, \[store, project\.media\]\);/);
    assert.match(timeline, /Pictures unavailable/, "a failure is shown, not left blank");
  });

  it("keeps only the latest seek while one is being read, and redraws the same frame without decoding", () => {
    assert.match(player, /if \(this\.seeking\) return;/);
    assert.match(player, /this\.held\.find\(\(x\) => x\.id === id && !used\.has\(x\)\)/);
  });

  it("does not hang when the browser holds sound back", () => {
    assert.match(player, /Promise\.race\(\[ctx\.resume\(\)/);
    assert.match(player, /ctx\.state !== "running"/);
  });

  it("keeps the playhead's time out of the editor's React state", () => {
    assert.doesNotMatch(dialog, /useState\(0\);\s*\n\s*const \[playing/, "no time state");
    assert.match(dialog, /onTime: clock\.set/);
    assert.match(timeline, /function Playhead\(\{ clock, pps, head, onGrab \}/);
  });

  it("rests the studio behind the open editor, and starts the turntable again afterwards", () => {
    const scene = read("src/components/StudioScene.tsx");
    assert.match(scene, /const editorOpen = usePathname\(\) === EDITOR_PATH;/);
    assert.match(scene, /tracing=\{rendering !== null \|\| editorOpen\}/);
    assert.match(read("src/studio/subject.tsx"), /if \(spin\) invalidate\(\);/);
    // the photographer's idle stops too: no one can see him (RULES 23)
    assert.match(scene, /<PhotographerV2 crew=\{crew\} visible=\{!camMode && !walk\} rest=\{tracing\} \/>/);
    assert.match(read("src/studio/crew/v2/PhotographerV2.tsx"), /if \(!model \|\| !visible \|\| rest\) return;/);
  });

  it("reads the picture again at a new size only when resizing stops, not on every move of a splitter", () => {
    assert.match(dialog, /else timer = window\.setTimeout\(resize, 140\);/);
    assert.match(dialog, /const ro = new ResizeObserver\(\(\) => fit\(false\)\);/);
  });

  it("draws the ruler and the waveform once per change, never per frame", () => {
    // the only part that follows the clock is the playhead (and the view's scroll while playing)
    assert.equal([...timeline.matchAll(/useClock\(/g)].length, 1);
    assert.match(timeline, /\}, \[width, pps, fps\]\);/, "the ruler");
    assert.match(timeline, /\}, \[width, pps, offset, peaks, curve\]\);/, "the waveform");
    assert.match(timeline, /const curve = useMemo\(/);
    assert.match(read("src/studio/edit/media.ts"), /peakCache\.get\(key\)/, "a song's waveform is worked out once");
  });
});

describe("edit: stage B (speed, transitions, looks, the frame's shape)", () => {
  const two = () => {
    const p = applyEdit(emptyProject(), { type: "addClip", media: A, info: vA });
    return applyEdit(p, { type: "addClip", media: B, info: vB });
  };

  it("plays a clip faster or slower: its length on the timeline, and where in the recording each moment is", () => {
    let p = two();
    const id = p.clips[0].id;
    p = applyEdit(p, { type: "clip", id, patch: { speed: 2 } });
    assert.equal(clipDuration(p.clips[0]), 3);
    assert.equal(totalLength(p), 11);
    assert.ok(Math.abs(layersAt(p, 1).layers[0].src - 2) < 1e-9, "one second in is two seconds of the recording");
    p = applyEdit(p, { type: "clip", id, patch: { speed: 99 } });
    assert.equal(p.clips[0].speed, EDIT_LIMITS.speedMax);
    p = applyEdit(p, { type: "clip", id, patch: { speed: 0.01 } });
    assert.equal(p.clips[0].speed, EDIT_LIMITS.speedMin);
    // never shorter on the timeline than the shortest clip
    p = applyEdit(p, { type: "trim", id, in: 0, out: 0.5 });
    p = applyEdit(p, { type: "clip", id, patch: { speed: 4 } });
    assert.ok(clipDuration(p.clips[0]) >= EDIT_LIMITS.minClip - 1e-9);
  });

  it("splits a sped-up clip at the right place in its recording", () => {
    let p = applyEdit(two(), { type: "clip", id: 1, patch: { speed: 2 } });
    p = applyEdit(p, { type: "split", at: 1 });
    assert.deepEqual(p.clips.slice(0, 2).map((c) => [c.in, c.out, c.speed]), [[0, 2, 2], [2, 6, 2]]);
  });

  it("overlaps two clips for a transition, shortens the video by it, and never by more than half a clip", () => {
    let p = two();
    const second = p.clips[1].id;
    p = applyEdit(p, { type: "transition", id: second, kind: "cross", duration: 1 });
    assert.equal(transitionInto(p, 1), 1);
    assert.equal(totalLength(p), 13);
    assert.deepEqual(clipStarts(p), [0, 5]);
    const mid = layersAt(p, 5.5);
    assert.deepEqual(mid.layers.map((l) => l.index), [0, 1]);
    assert.equal(mid.mix?.kind, "cross");
    assert.ok(Math.abs((mid.mix?.progress ?? 0) - 0.5) < 1e-9);
    assert.equal(layersAt(p, 4.9).layers.length, 1);
    assert.equal(layersAt(p, 6.1).layers.length, 1);
    // during it, the clip that counts is the one more on screen
    assert.equal(locate(p, 5.2)?.index, 0);
    assert.equal(locate(p, 5.8)?.index, 1);
    // a short clip caps it
    p = applyEdit(p, { type: "trim", id: second, in: 0, out: 1 });
    assert.equal(transitionInto(p, 1), 0.5);
    // the first clip never has one; moving a clip to the front drops its
    assert.equal(applyEdit(p, { type: "transition", id: p.clips[0].id, kind: "wipe" }), p);
    p = applyEdit(p, { type: "moveClip", id: second, to: 0 });
    assert.equal(p.clips[0].transition, null);
    assert.equal(applyEdit(p, { type: "transition", id: second, kind: "sparkle" as never }), p);
  });

  it("puts one transition at every cut, and takes them all off", () => {
    let p = applyEdit(two(), { type: "addClip", media: A, info: vA });
    p = applyEdit(p, { type: "transitionAll", kind: "black", duration: 0.4 });
    assert.deepEqual(p.clips.map((c) => c.transition?.kind ?? null), [null, "black", "black"]);
    p = applyEdit(p, { type: "transitionAll", kind: null });
    assert.ok(p.clips.every((c) => c.transition === null));
  });

  it("sets looks, adjustments, effects, motion and fades within range; duplicates a clip", () => {
    let p = two();
    p = applyEdit(p, { type: "clip", id: 1, patch: { look: "mono", brightness: 5, vignette: -1, grain: 0.4, motion: "zoomIn", fadeIn: 99, fit: "cover" } });
    const c = p.clips[0];
    assert.deepEqual([c.look, c.brightness, c.vignette, c.grain, c.motion, c.fadeIn, c.fit], ["mono", 1, 0, 0.4, "zoomIn", EDIT_LIMITS.clipFadeMax, "cover"]);
    assert.equal(applyEdit(p, { type: "clip", id: 1, patch: { look: "mono" } }), p, "no change is no step");
    assert.equal(applyEdit(p, { type: "clip", id: 1, patch: { look: "nope" as never } }), p);
    p = applyEdit(p, { type: "duplicateClip", id: 1 });
    assert.equal(p.clips.length, 3);
    assert.deepEqual([p.clips[1].look, p.clips[1].media, p.clips[1].transition], ["mono", A, null]);
    assert.notEqual(p.clips[1].id, p.clips[0].id);
  });

  it("fades a clip from and to black", () => {
    assert.equal(clipFade({ fadeIn: 0, fadeOut: 0 }, 0, 4), 1);
    assert.equal(clipFade({ fadeIn: 1, fadeOut: 0 }, 0, 4), 0);
    assert.equal(clipFade({ fadeIn: 1, fadeOut: 0 }, 0.5, 4), 0.5);
    assert.equal(clipFade({ fadeIn: 0, fadeOut: 2 }, 3, 4), 0.5);
    assert.equal(clipFade({ fadeIn: 0, fadeOut: 2 }, 4, 4), 0);
  });

  it("gives the video a shape, keeping the first clip's short side, and exports no larger than the edit", () => {
    let p = two();
    assert.deepEqual(outputFrame(p), { width: 1920, height: 1080, fps: 30 });
    p = applyEdit(p, { type: "frame", frame: "9:16" });
    assert.deepEqual(outputFrame(p), { width: 1080, height: 1920, fps: 30 });
    p = applyEdit(p, { type: "frame", frame: "1:1" });
    assert.deepEqual(outputFrame(p), { width: 1080, height: 1080, fps: 30 });
    assert.equal(applyEdit(p, { type: "frame", frame: "3:1" as never }), p);
    assert.deepEqual(exportSize({ width: 3840, height: 2160 }, 1080), { width: 1920, height: 1080 });
    assert.deepEqual(exportSize({ width: 1080, height: 1350 }, 720), { width: 720, height: 900 });
    assert.deepEqual(exportSize({ width: 1920, height: 1080 }, 2160), { width: 1920, height: 1080 }, "never enlarged");
    assert.deepEqual(exportSize({ width: 1920, height: 1080 }, 0), { width: 1920, height: 1080 });
    assert.equal(editFileName(p, { width: 720, height: 720 }), "studio-edit-720x720-30fps-14s.mp4");
  });

  it("packs overlapping titles into rows", () => {
    assert.deepEqual(titleRows([{ start: 0, end: 2 }, { start: 1, end: 3 }, { start: 2, end: 4 }, { start: 2.5, end: 5 }]), [0, 1, 0, 2]);
    assert.deepEqual(titleRows([]), []);
  });

  it("adds a title from a preset, with a colour and a box", () => {
    let p = applyEdit(two(), { type: "addTitle", at: 1, preset: { text: "Name\u0007 · detail", style: "sans", size: "s", place: "bottom", box: true } });
    const t = p.titles[0];
    assert.deepEqual([t.text, t.style, t.size, t.place, t.box, t.color], ["Name  · detail", "sans", "s", "bottom", true, "white"]);
    p = applyEdit(p, { type: "title", id: t.id, patch: { color: "amber", box: false } });
    assert.deepEqual([p.titles[0].color, p.titles[0].box], ["amber", false]);
    assert.equal(applyEdit(p, { type: "title", id: t.id, patch: { color: "puce" as never } }), p);
  });

  it("reads a version 1 project (stage A) and upgrades it; writes and reads the new fields byte for byte", () => {
    const v1 = {
      v: 1, nextId: 4,
      media: { [A]: vA, [SONG]: song },
      clips: [{ id: 1, media: A, in: 0, out: 3 }, { id: 2, media: A, in: 3, out: 6 }],
      titles: [{ id: 3, text: "Old", start: 0, end: 2, style: "serif", size: "m", place: "bottom" }],
      music: { media: SONG, offset: 0, volume: 0.8, fadeIn: 1, fadeOut: 2 },
    };
    const p = validateProject(JSON.parse(JSON.stringify(v1)));
    assert.equal(p.v, 5);
    assert.equal(p.frame, "auto");
    assert.deepEqual(p.overlays, []);
    assert.deepEqual([p.titles[0].transform, p.titles[0].keys], [{ x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }, []]);
    assert.deepEqual(p.clips[0], newClip(1, A, 0, 3));
    assert.deepEqual([p.titles[0].color, p.titles[0].box], ["white", false]);
    assert.equal(totalLength(p), 6);
    assert.throws(() => validateProject({ ...v1, extra: 1 }), /unknown fields/);
    // a full stage B project round-trips to the same text
    let q = applyEdit(p, { type: "transition", id: 2, kind: "slide", duration: 0.7 });
    q = applyEdit(q, { type: "clip", id: 1, patch: { speed: 1.5, look: "warm", blur: 0.2, motion: "panLeft", fadeIn: 0.5 } });
    q = applyEdit(q, { type: "frame", frame: "4:5" });
    q = applyEdit(q, { type: "title", id: 3, patch: { color: "sky", box: true } });
    assert.equal(JSON.stringify(validateProject(JSON.parse(JSON.stringify(q)))), JSON.stringify(q));
  });

  it("draws with filters and motion that are functions of the clip alone", () => {
    const plain = { look: "none", brightness: 0, contrast: 0, saturation: 0, blur: 0 } as const;
    assert.equal(clipFilter(plain, 1080), "none");
    assert.equal(clipFilter({ ...plain, look: "mono" }, 1080), "grayscale(1) contrast(1.1)");
    assert.equal(clipFilter({ ...plain, brightness: 0.5, saturation: -1, blur: 0.5 }, 1000), "brightness(1.25) saturate(0) blur(6px)");
    // the blur is a share of the frame, so the preview and a 4K export blur alike
    assert.equal(clipFilter({ ...plain, blur: 0.5 }, 2000), "blur(12px)");
    assert.deepEqual(motionAt("none", 0.3), { scale: 1, dx: 0, dy: 0, rot: 0 });
    assert.equal(motionAt("zoomIn", 0).scale, 1);
    assert.equal(motionAt("zoomIn", 1).scale, MOTION_SCALE);
    assert.equal(motionAt("zoomOut", 1).scale, 1);
    assert.ok(motionAt("panLeft", 0).dx > 0 && motionAt("panLeft", 1).dx < 0);
    // a pan never shows past the picture's edge: it is enlarged by more than it moves
    assert.ok((motionAt("panLeft", 0).scale - 1) / 2 >= Math.abs(motionAt("panLeft", 0).dx));
    const r = fitCover(1920, 1080, 1080, 1350);
    assert.ok(Math.abs(r.h - 1350) < 1e-9 && r.w > 1080 && r.x < 0, "cover fills and overflows the sides");
  });

  it("uses no shader: looks and adjustments are the canvas's own filters", () => {
    const src = read("src/studio/edit/compose.ts");
    assert.doesNotMatch(src, /gl_FragColor|precision (high|medium)p|WebGL|getContext\("webgl/);
    assert.match(src, /to\.filter = filter/);
    assert.match(src, /mulberry32\(4051\)/, "the grain is seeded");
  });
});

describe("edit: stage C (logos, stickers, keyframes, copy and paste)", () => {
  const LOGO = hex("logo");
  const logo: ImageMedia = { kind: "image", name: "logo.png", bytes: 5, width: 400, height: 200 };
  const withLogo = () => {
    let p = applyEdit(twoClips(), { type: "addOverlay", at: 1, overlay: { kind: "image", media: LOGO, info: logo } });
    p = applyEdit(p, { type: "addOverlay", at: 2, overlay: { kind: "sticker", sticker: "star" } });
    return p;
  };
  const k = (t: number, x: number, ease: Keyframe["ease"] = "linear"): Keyframe => ({ ...IDENTITY, x, t, ease });

  it("moves between keyframes, holding before the first and after the last", () => {
    const keys = [k(1, 0), k(3, 1)];
    assert.deepEqual(transformAt({ ...IDENTITY, x: 0.5 }, [], 2), { ...IDENTITY, x: 0.5 });
    assert.equal(transformAt(IDENTITY, keys, 0).x, 0);
    assert.equal(transformAt(IDENTITY, keys, 2).x, 0.5);
    assert.equal(transformAt(IDENTITY, keys, 9).x, 1);
    // smooth eases in and out: slower than linear near a keyframe, the same half way
    const sm = [k(1, 0, "smooth"), k(3, 1)];
    assert.ok(transformAt(IDENTITY, sm, 1.4).x < transformAt(IDENTITY, keys, 1.4).x);
    assert.ok(Math.abs(transformAt(IDENTITY, sm, 2).x - 0.5) < 1e-12);
  });

  it("adds logos and stickers, timed and placed; a logo's media is kept and pruned with it", () => {
    const p = withLogo();
    assert.equal(p.overlays.length, 2);
    const [L, S] = p.overlays;
    assert.deepEqual([L.kind, L.media, L.sticker, S.kind, S.sticker, S.color], ["image", LOGO, null, "sticker", "star", "amber"]);
    assert.equal(L.end, totalLength(p), "a logo runs to the end");
    assert.ok(Math.abs(S.end - S.start - 2.5) < 1e-9);
    assert.equal(applyEdit(p, { type: "addOverlay", at: 0, overlay: { kind: "sticker", sticker: "nope" as never } }), p);
    // a picture key that is already a recording is refused
    assert.equal(applyEdit(p, { type: "addOverlay", at: 0, overlay: { kind: "image", media: A, info: logo } }), p);
    const q = applyEdit(p, { type: "removeOverlay", id: L.id });
    assert.equal(q.media[LOGO], undefined);
    assert.equal(JSON.stringify(validateProject(JSON.parse(JSON.stringify(p)))), JSON.stringify(p));
  });

  it("a change to a transform sets it; once there are keyframes it keys the playhead", () => {
    let p = withLogo();
    const S = { kind: "overlay" as const, id: p.overlays[1].id };
    const start = p.overlays[1].start;
    p = applyEdit(p, { type: "transform", target: S, at: start + 1, patch: { scale: 2, rotation: 400 } });
    assert.deepEqual([p.overlays[1].transform.scale, p.overlays[1].transform.rotation, p.overlays[1].keys.length], [2, 360, 0]);
    p = applyEdit(p, { type: "keyframe", target: S, at: start, op: "add" });
    p = applyEdit(p, { type: "transform", target: S, at: start + 2, patch: { x: 0.5 } });
    const keys = p.overlays[1].keys;
    assert.deepEqual(keys.map((x) => [x.t, x.x, x.scale]), [[0, 0, 2], [2, 0.5, 2]]);
    assert.ok(Math.abs(transformOf(p, S, start + 1)!.x - 0.25) < 1e-12);
    assert.equal(keyIndexAt(p, S, start + 2), 1);
    // ease, then remove: the last keyframe's values stay
    p = applyEdit(p, { type: "keyEase", target: S, at: start, ease: "linear" });
    assert.equal(p.overlays[1].keys[0].ease, "linear");
    p = applyEdit(p, { type: "keyframe", target: S, at: start, op: "remove" });
    p = applyEdit(p, { type: "keyframe", target: S, at: start + 2, op: "remove" });
    assert.deepEqual([p.overlays[1].keys.length, p.overlays[1].transform.x], [0, 0.5]);
    // clear keeps what shows at the playhead
    p = applyEdit(p, { type: "keyframe", target: S, at: start, op: "add" });
    p = applyEdit(p, { type: "transform", target: S, at: start + 2, patch: { x: -0.5 } });
    p = applyEdit(p, { type: "clearKeys", target: S, at: start + 1 });
    assert.deepEqual([p.overlays[1].keys.length, p.overlays[1].transform.x], [0, 0]);
    assert.equal(JSON.stringify(validateProject(JSON.parse(JSON.stringify(p)))), JSON.stringify(p));
  });

  it("a clip's keyframes stay on its picture when it is trimmed", () => {
    let p = twoClips();
    const C = { kind: "clip" as const, id: p.clips[0].id };
    p = applyEdit(p, { type: "keyframe", target: C, at: 3, op: "add" });
    assert.equal(p.clips[0].keys[0].t, 3, "in recording time");
    p = applyEdit(p, { type: "trim", id: C.id, in: 1, out: p.clips[0].out });
    assert.equal(p.clips[0].keys[0].t, 3);
    assert.ok(Math.abs(keyOnTimeline(p, C, 3)! - 2) < 1e-9, "now two seconds into the timeline");
  });

  it("copies, cuts and pastes, keeping spacing and refusing past the limits", () => {
    const p = withLogo();
    const refs = [{ kind: "clip" as const, id: p.clips[0].id }, ...p.overlays.map((o) => ({ kind: "overlay" as const, id: o.id }))];
    const cb = copyItems(p, refs)!;
    assert.deepEqual(clipboardMedia(cb).sort(), [A, LOGO].sort());
    assert.equal(copyItems(p, [{ kind: "title", id: 999 }]), null);
    const cut = applyEdit(p, { type: "removeMany", refs });
    assert.deepEqual([cut.clips.length, cut.overlays.length, cut.media[LOGO]], [1, 0, undefined]);
    // paste at 1 s into the remaining clip: the clip goes after it, the overlays from the playhead
    const q = applyEdit(cut, { type: "paste", at: 1, items: cb });
    assert.deepEqual(q.clips.map((c) => c.media), [B, A]);
    assert.equal(q.overlays.length, 2);
    const gap = p.overlays[1].start - p.overlays[0].start;
    assert.ok(Math.abs(q.overlays[0].start - 1) < 1e-9 && Math.abs(q.overlays[1].start - q.overlays[0].start - gap) < 1e-9);
    assert.equal(new Set([...q.clips, ...q.overlays].map((x) => x.id)).size, 4, "new ids");
    assert.ok(q.overlays.every((o) => o.id >= cut.nextId));
    assert.equal(q.media[LOGO]?.kind, "image");
    assert.equal(JSON.stringify(validateProject(JSON.parse(JSON.stringify(q)))), JSON.stringify(q));
    // all or nothing at a limit
    let full = q;
    for (let i = 0; i < 40; i++) full = applyEdit(full, { type: "addOverlay", at: 0, overlay: { kind: "sticker", sticker: "heart" } });
    assert.equal(full.overlays.length, EDIT_LIMITS.overlays);
    assert.equal(applyEdit(full, { type: "paste", at: 0, items: cb }), full);
    // a clipboard that does not know its media is refused
    assert.equal(applyEdit(emptyProject(), { type: "paste", at: 0, items: { ...cb, media: {} } }).clips.length, 0);
  });

  it("reads a version 2 project and refuses bad overlays and keyframes", () => {
    const v2 = JSON.parse(JSON.stringify(twoClips())) as Record<string, unknown>;
    v2.v = 2;
    delete v2.overlays;
    // what version 5 added to the project itself was not there either
    delete v2.sounds;
    delete v2.markers;
    for (const c of v2.clips as Record<string, unknown>[]) {
      delete c.transform;
      delete c.keys;
    }
    const p = validateProject(v2);
    assert.deepEqual([p.v, p.overlays, p.clips[0].keys], [5, [], []]);
    const bad = (f: (o: Record<string, unknown>) => void) => {
      const o = JSON.parse(JSON.stringify(withLogo())) as Record<string, unknown>;
      f(o);
      return () => validateProject(o);
    };
    const ov = (o: Record<string, unknown>) => o.overlays as Record<string, unknown>[];
    assert.throws(bad((o) => (ov(o)[1].sticker = "skull")), /one of/);
    assert.throws(bad((o) => (ov(o)[0].media = A)));
    assert.throws(bad((o) => ((ov(o)[0].transform as { scale: number }).scale = 50)), /out of range/);
    assert.throws(bad((o) => (ov(o)[1].keys = [k(1, 0), k(1, 0.2)])), /order|increas/);
    assert.throws(bad((o) => (((o.media as Record<string, ImageMedia>)[LOGO]) as { width: number }).width = 99999), /out of range/);
  });

  it("draws stickers in code, and finds what was clicked on a turned box", () => {
    assert.deepEqual(Object.keys(STICKER_DEFS).sort(), [...STICKERS].sort());
    const calls: string[] = [];
    const g = new Proxy({}, { get: (_t, prop) => (prop === "measureText" ? () => ({ width: 10 }) : (...a: unknown[]) => void calls.push(String(prop) + a.length)), set: () => true }) as unknown as CanvasRenderingContext2D;
    (globalThis as { Path2D?: unknown }).Path2D ??= class { moveTo() {} lineTo() {} closePath() {} arc() {} bezierCurveTo() {} quadraticCurveTo() {} roundRect() {} ellipse() {} rect() {} };
    for (const id of STICKERS) drawSticker(g, id, 100, "rose", "sans-serif");
    assert.ok(calls.length > STICKERS.length);
    const src = read("src/studio/edit/stickers.ts");
    assert.doesNotMatch(src, /drawImage|new Image|fetch\(|url\(/, "no picture files");
    assert.deepEqual(overlaySize({ kind: "image", sticker: null }, { width: 400, height: 200 }, 1, 1920, 1080), { w: 270, h: 135 });
    const box = { kind: "overlay" as const, id: 1, cx: 0, cy: 0, w: 100, h: 10, rotation: Math.PI / 2 };
    assert.equal(pickBox([box], 0, 40), box, "turned a quarter, it is tall");
    assert.equal(pickBox([box], 40, 0), null);
    // at its first frame a sticker is still faded out, but it can be grabbed (found in the browser check)
    const p = applyEdit(twoClips(), { type: "addOverlay", at: 1, overlay: { kind: "sticker", sticker: "star" } });
    const scene = { layers: [], mix: null, titles: p.titles, overlays: p.overlays, pictures: new Map(), families: { serif: "serif", sans: "sans-serif" } };
    assert.equal(drawFrame(g, 1920, 1080, { ...scene, t: 1 }).filter((b) => b.kind === "overlay").length, 1);
    assert.equal(drawFrame(g, 1920, 1080, { ...scene, t: 0.5 }).filter((b) => b.kind === "overlay").length, 0);
  });
});

describe("edit: its own page (ADR-015 \"The editor as its own page\")", () => {
  it("keeps the studio in the layout, mounted and resting behind the editor's page", () => {
    assert.match(read("src/app/studio/layout.tsx"), /return <StudioShell>\{children\}<\/StudioShell>;/);
    assert.match(read("src/app/studio/page.tsx"), /return null;/);
    const shell = read("src/components/StudioShell.tsx");
    assert.match(shell, /const editorOpen = usePathname\(\) === EDITOR_PATH;/);
    // hidden, never unmounted, and the same size (so the canvas is not resized)
    assert.match(shell, /className=\{editorOpen \? "invisible fixed inset-0" : "fixed inset-0"\} inert=\{editorOpen\}/);
    // not started at all when the editor's address is opened directly, and only on a computer (studio/boot.test.ts)
    assert.match(shell, /useState\(false\)/);
    assert.match(shell, /if \(!started && !editorOpen && desktop\) setStarted\(true\);/);
  });

  it("hands a recording over in memory, once, and never loses a newer one", () => {
    assert.equal(EDITOR_PATH, "/studio/edit");
    assert.equal(peekIncoming(), null);
    const a = new Blob(["a"]), b = new Blob(["b"]);
    handOver(a, "a.mp4");
    const first = peekIncoming()!;
    assert.equal(first.blob, a);
    // read twice (an effect run twice) and it is still there
    assert.equal(peekIncoming(), first);
    handOver(b, "b.mp4");
    clearIncoming(first.id);
    assert.equal(peekIncoming()?.blob, b, "clearing an older one leaves the newer");
    clearIncoming(peekIncoming()!.id);
    assert.equal(peekIncoming(), null);
    // the studio leaves it, then goes to the page; the page clears it only from the run that added it
    const scene = read("src/components/StudioScene.tsx");
    assert.ok(scene.indexOf("handOver(clip.blob, clip.name)") < scene.indexOf("router.push(EDITOR_PATH)"));
    const page = read("src/components/edit/EditorPage.tsx");
    assert.match(page, /if \(!live\) return;\s*\n\s*\/\/[^\n]*\n\s*if \(incoming\) clearIncoming\(incoming\.id\);/);
  });

  it("writes times to the frame, as editors do", () => {
    assert.equal(timecode(0, 30), "00:00:00:00");
    assert.equal(timecode(4.5, 30), "00:00:04:15");
    assert.equal(timecode(61 + 29 / 30, 30), "00:01:01:29");
    assert.equal(timecode(3601, 60), "01:00:01:00");
    assert.equal(timecode(1 / 30 - 1e-9, 30), "00:00:00:01", "to the nearest frame");
    assert.equal(timecode(2, 29.97), "00:00:02:00", "a fractional rate counts in whole frames");
    assert.equal(formatTime(4.25), "0:04.3");
    // the ruler's labels are at least 96 px apart, in frames only when they are under a second apart
    for (const pps of [8, 40, 120, 400, 2000]) {
      const r = rulerSteps(pps, 30);
      assert.ok(r.major * pps >= 96 || r.major === 600, `${pps}`);
      assert.ok(r.minor * pps >= 6);
      assert.equal(r.frames, r.major < 1);
    }
    assert.equal(rulerSteps(2000, 30).frames, true);
  });

  it("keeps its panels' sizes as this device's choice, read strictly, apart from the edit", () => {
    const page = read("src/components/edit/EditorPage.tsx");
    assert.match(page, /const LAYOUT_KEY = "three-lab\.studio\.edit-layout\.v1";/);
    assert.match(page, /if \(!t \|\| t\.length > 200\) return LAYOUT_DEFAULT;/);
    assert.doesNotMatch(read("src/studio/edit/project.ts"), /layout|LAYOUT/, "the layout is not in the edit document");
  });
});

describe("edit: a modern editor (ADR-015 \"A modern editor\")", () => {
  const files = (dir: string): string[] =>
    readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.(tsx?|css)$/.test(e.name) && !e.name.endsWith(".test.ts") ? [path.join(dir, e.name)] : []));

  it("sets every colour it uses on its own root, so a stale stylesheet cannot take them away", () => {
    const theme = read("src/components/edit/theme.ts");
    const defined = new Set([...theme.matchAll(/"(--[a-z0-9-]+)"/g)].map((m) => m[1]));
    const used = new Set(files("src/components/edit").flatMap((f) => [...read(f).matchAll(/var\((--ed-[a-z0-9-]+)\)/g)].map((m) => m[1])));
    assert.ok(used.size >= 12, `${used.size} colours`);
    for (const v of used) assert.ok(defined.has(v), `${v} is used but not set in theme.ts`);
    // shadcn/ui's tokens too: its components inside the editor read these
    for (const v of ["--background", "--foreground", "--card", "--popover", "--popover-foreground", "--primary", "--primary-foreground", "--secondary", "--muted", "--muted-foreground", "--accent", "--destructive", "--border", "--input", "--ring", "--radius"]) assert.ok(defined.has(v), `${v} is not set in theme.ts`);
    const page = read("src/components/edit/EditorPage.tsx");
    assert.match(page, /className=\{cx\(rootClass, [^}]*\)\} style=\{rootStyle\}/);
    assert.match(theme, /export const rootClass = "dark /, "shadcn/ui's dark variants apply inside the editor");
    // and none of it hangs on the global stylesheet
    assert.doesNotMatch(read("src/app/globals.css"), /--ed-|\.ed-root|\.ed-range/);
    for (const f of files("src/components/edit")) assert.doesNotMatch(read(f), /\bed-(root|mono|range|tip|pop-in)\b/, f);
  });

  it("has no stylesheet of its own: a CSS module's classes are silently never applied in this project", () => {
    // next.config.ts sends every .css file through the Tailwind loader as plain CSS, so `import css from "x.module.css"`
    // gives an empty class map. A tooltip styled that way became an ordinary block and pushed the page up each time it showed.
    assert.match(read("next.config.ts"), /"\*\.css": \{\s*loaders: \["@tailwindcss\/turbopack"\],\s*as: "\*\.css",/);
    const all = (dir: string): string[] => readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    assert.deepEqual(all("src").filter((f) => /\.module\.(css|scss)$/.test(f)), [], "no CSS modules under src");
    for (const f of files("src/components/edit")) assert.doesNotMatch(read(f), /\.module\.css|className=\{css\.|cx\(css\./, f);
  });

  it("puts everything that floats in a layer that can never take room in the layout", () => {
    const page = read("src/components/edit/EditorPage.tsx");
    // the layer: fixed, with no size, inside the editor's root (so it takes its colours)
    assert.match(page, /<div ref=\{setLayer\} className="fixed left-0 top-0 z-50 size-0 [^"]*" data-editor-layer>/);
    assert.match(page, /<PortalContainerProvider value=\{layer\}>/);
    assert.match(page, /<Toaster [^>]*\/>\s*<\/div>/, "the toasts are in it too");
    // every shadcn/ui part that portals goes to the container it is given
    for (const f of ["tooltip", "popover", "dropdown-menu", "context-menu", "dialog", "select"]) {
      const src = read(`src/components/ui/${f}.tsx`);
      const portals = [...src.matchAll(/<\w+Primitive\.Portal\b[^>]*>/g)].map((m) => m[0]);
      assert.ok(portals.length >= 1, f);
      for (const tag of portals) assert.match(tag, /container=\{usePortalContainer\(\)\}/, `${f}: ${tag}`);
    }
    // nothing in the editor draws a tooltip by hand any more
    for (const f of files("src/components/edit")) assert.doesNotMatch(read(f), /role="tooltip"|data-tip=|TooltipLayer/, f);
    // the page does not rubber-band, and the root's line height is a whole number of pixels
    assert.match(page, /overscroll-none/);
    assert.match(read("src/components/edit/theme.ts"), /lineHeight: "18px"/);
  });

  it("is made of the app's shadcn/ui components", () => {
    const ui = read("src/components/edit/ui.tsx");
    for (const c of ["button", "card", "input", "kbd", "select", "slider", "spinner", "tabs", "toggle-group", "tooltip"]) assert.match(ui, new RegExp(`from "@/components/ui/${c}"`), `ui.tsx uses ${c}`);
    const page = read("src/components/edit/EditorPage.tsx");
    for (const c of ["context-menu", "dialog", "dropdown-menu", "popover", "progress", "scroll-area", "separator", "toast", "tooltip"]) assert.match(page, new RegExp(`from "@/components/ui/${c}"`), `the page uses ${c}`);
    const panels = read("src/components/edit/panels.tsx");
    for (const c of ["scroll-area", "skeleton", "tabs"]) assert.match(panels, new RegExp(`from "@/components/ui/${c}"`), `the panels use ${c}`);
    // a tooltip goes inside a toggle, never around it: around it, its open/closed state overwrites the toggle's on/off state
    assert.doesNotMatch(ui, /<Tip[^>]*>\s*<ToggleGroupItem/);
    // the toasts are Sileo now (ADR-017): Sonner is gone, and the theme package its template wanted was never installed
    const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
    assert.equal(pkg.dependencies.sonner, undefined);
    assert.equal(pkg.dependencies["next-themes"], undefined);
  });

  it("centres the Play icon on whole pixels, with no nudge", () => {
    const page = read("src/components/edit/EditorPage.tsx");
    // an even icon in an even button: 17 px in 40 px left half a pixel on each side
    assert.match(page, /className="mx-1\.5 size-10 rounded-full/);
    assert.match(page, /<PlayIcon weight="fill" className="size-\[18px\]"/);
    assert.match(page, /<PauseIcon weight="fill" className="size-\[18px\]"/);
    assert.doesNotMatch(page, /PlayIcon[^>]*translate-x/);
  });

  it("draws clips joined by a transition meeting at its middle, with nothing hidden and no gap", () => {
    let p = applyEdit(emptyProject(), { type: "addClip", media: A, info: vA });
    p = applyEdit(p, { type: "addClip", media: B, info: vB });
    p = applyEdit(p, { type: "addClip", media: A, info: vA });
    p = applyEdit(p, { type: "transition", id: p.clips[1].id, kind: "cross", duration: 1 });
    const s = clipSeams(p);
    const starts = clipStarts(p);
    assert.equal(s[0].from, 0);
    assert.ok(Math.abs(s[0].to - (starts[1] + 0.5)) < 1e-9, "the seam is halfway through the transition");
    assert.equal(s[1].from, s[0].to, "they meet");
    assert.ok(Math.abs(s[1].to - starts[2]) < 1e-9, "a plain cut is where the next clip starts");
    assert.equal(s[2].from, s[1].to);
    assert.ok(Math.abs(s[2].to - totalLength(p)) < 1e-9, "the last ends with the video");
  });

  it("takes dropped logos and music only, by name or type, to be checked as if chosen", () => {
    assert.equal(dropKind({ name: "logo.PNG", type: "" }), "picture");
    assert.equal(dropKind({ name: "x", type: "image/webp" }), "picture");
    assert.equal(dropKind({ name: "photo.jpeg", type: "image/jpeg" }), "picture");
    assert.equal(dropKind({ name: "song.mp3", type: "audio/mpeg" }), "music");
    assert.equal(dropKind({ name: "take.flac", type: "" }), "music");
    for (const f of [{ name: "clip.mp4", type: "video/mp4" }, { name: "icon.svg", type: "image/svg+xml" }, { name: "anim.gif", type: "image/gif" }, { name: "notes.txt", type: "text/plain" }]) assert.equal(dropKind(f), null, f.name);
    // dropped files go through the same functions as chosen ones, which check them (RULES 28)
    const page = read("src/components/edit/EditorPage.tsx");
    assert.match(page, /if \(k === "picture"\) await addPicture\(f\);/);
    assert.match(page, /await addMusic\(f\);/);
    assert.match(page, /const info = await probePicture\(file, file\.name\);/);
  });

  it("keeps its menus and toasts honest: the rights notes, the storage note and Cancel are there", () => {
    const page = read("src/components/edit/EditorPage.tsx");
    const panels = read("src/components/edit/panels.tsx");
    assert.match(page, /Nothing is uploaded\./);
    assert.match(page, /may clear them if the disk fills/);
    assert.match(page, /data-cancel-export/);
    assert.match(page, /title: "Exporting",[^\n]*action: \{ label: "Cancel", onClick: \(\) => abort\.current\?\.abort\(\) \}/, "the export's toast can cancel it");
    assert.match(panels, /must be yours to use/);
    assert.match(panels, /right to use/);
  });
});

describe("edit: previews, the playhead's grab, a steady picture, panels that fit (2026-12-03)", () => {
  const two = () => {
    let p = applyEdit(emptyProject(), { type: "addClip", media: A, info: vA });
    p = applyEdit(p, { type: "addClip", media: B, info: vB });
    return p;
  };

  it("plans what to show for each kind of change", () => {
    let p = two();
    const [a, b] = p.clips;
    // a look: the playhead's own frame when it is on the clip (nothing is decoded), else the clip's middle
    assert.deepEqual(previewPlan(p, "still", a.id, 2), { at: 2, stretch: null });
    assert.deepEqual(previewPlan(p, "still", b.id, 2), { at: 6 + 8 / 2, stretch: null });
    // a transition: around the cut, from a little before it to a little after its end
    p = applyEdit(p, { type: "transition", id: b.id, kind: "cross", duration: 1 });
    const start = clipStarts(p)[1];
    assert.deepEqual(previewPlan(p, "transition", b.id, 0)!.stretch, { from: start - PREVIEW_LEAD, to: start + 1 + PREVIEW_LEAD, loop: true });
    // a movement: the clip, at most a few seconds of it
    const m = previewPlan(p, "motion", b.id, 0)!.stretch!;
    assert.equal(m.from, start);
    assert.equal(m.to, start + Math.min(clipDuration(p.clips[1]), PREVIEW_MOTION_MAX));
    // fades: the fade and a moment after it, at the clip's start or end
    p = applyEdit(p, { type: "clip", id: a.id, patch: { fadeIn: 0.5, fadeOut: 1 } });
    assert.deepEqual(previewPlan(p, "fadeIn", a.id, 0)!.stretch, { from: 0, to: 0.5 + PREVIEW_FADE_TAIL, loop: true });
    const end = clipStarts(p)[0] + clipDuration(p.clips[0]);
    const fo = previewPlan(p, "fadeOut", a.id, 0)!.stretch!;
    assert.ok(Math.abs(fo.to - end) < 1e-9 && Math.abs(fo.from - (end - 1 - PREVIEW_FADE_TAIL)) < 1e-9);
    // never outside the edit, and nothing for a clip that is not in it
    assert.ok(previewPlan(two(), "transition", two().clips[0].id, 0)!.stretch!.from >= 0);
    assert.equal(previewPlan(p, "still", 999, 0), null);
  });

  it("looks at a change without making it, after a moment, and makes it in one step when clicked", () => {
    const page = read("src/components/edit/EditorPage.tsx");
    const show = page.slice(page.indexOf("const showPreview = useCallback("), page.indexOf("const commitPreview = useCallback("));
    assert.doesNotMatch(show, /apply\(|setHistory\(/, "a look never changes the edit");
    assert.match(show, /\}, 140\);/, "passing over tiles on the way elsewhere starts nothing (RULES 28j)");
    const commit = page.slice(page.indexOf("const commitPreview = useCallback("), page.indexOf("/* ---------- logos and stickers"));
    assert.equal([...commit.matchAll(/apply\(/g)].length, 1, "one undo step");
    // the player draws the change, then the edit as it is, with the playhead where it was
    const player = read("src/studio/edit/player.ts");
    assert.match(player, /preview\(p: EditProject, at: number, stretch: Stretch \| null\)/);
    assert.match(player, /void this\.seek\(Math\.min\(r\.t, totalLength\(r\.project\)\)\);/);
    assert.match(player, /if \(this\.real\) this\.endPreview\(\);/, "playing puts a look away first");
    // the tiles draw the change with the one drawFrame, from the timeline's pictures (no decoding)
    const tiles = read("src/components/edit/previews.tsx");
    assert.match(tiles, /import \{ drawFrame, type LayerImage \} from "@\/studio\/edit\/compose";/);
    assert.doesNotMatch(tiles, /openFrames|decodePicture|thumbnailsFor/);
    assert.match(tiles, /prefers-reduced-motion: reduce/, "they hold still with reduce motion");
  });

  it("can be taken by its head or its line, with a hand, and does not jump when taken", () => {
    const t = read("src/components/edit/Timeline.tsx");
    assert.match(t, /data-playhead-head/);
    assert.match(t, /pointer-events-auto absolute -left-\[5\.25px\] bottom-0 h-\[14px\] w-3 cursor-grab /);
    assert.match(t, /pointer-events-auto absolute inset-y-0 -left-\[3\.5px\] w-2 cursor-grab active:cursor-grabbing" onPointerDown=\{onGrab\} data-playhead-line/);
    assert.match(t, /capture\(e, \{ kind: "seek", dx: xOf\(e\) - clock\.get\(\) \* pps \}\)/, "held where it was taken");
    assert.match(t, /seeking && "cursor-grabbing \*\*:cursor-grabbing!"/, "a closed hand while dragging, wherever the pointer goes");
    assert.doesNotMatch(t, /cursor-text/, "no text cursor on the ruler");
  });

  it("keeps the picture on screen when the canvas is resized (a new shape, a moved splitter)", () => {
    const page = read("src/components/edit/EditorPage.tsx");
    assert.match(page, /if \(player\.current\) player\.current\.resize\(W, H\);/);
    const player = read("src/studio/edit/player.ts");
    const resize = player.slice(player.indexOf("  resize(W: number, H: number) {"), player.indexOf("  resized() {"));
    // the size is set, then what was shown is drawn again at once, then the frames are read for the new size
    assert.ok(resize.indexOf("c.width = W;") < resize.indexOf("this.paint(this.lastPaint.images"));
    assert.ok(resize.indexOf("this.paint(this.lastPaint.images") < resize.indexOf("this.resized();"));
    assert.match(player, /this\.lastPaint = \{ images, mix, t, videos \};/);
  });

  it("lets content in a scroll area take the area's width, so long names truncate", () => {
    // Radix wraps scrolled content in an inline display: table, which grows with its widest line
    assert.match(read("src/components/ui/scroll-area.tsx"), /data-slot="scroll-area-viewport"[\s\S]*?\[&>div\]:block!/);
  });
});

describe("edit: more presets (2026-12-03)", () => {
  const src = (f: string) => read("src", ...f.split("/"));
  const cover = (m: (typeof MOTIONS)[number], aspect: number) => {
    // a picture that fills the frame, enlarged, moved and turned, still covers it (no edge shows)
    for (let i = 0; i <= 400; i++) {
      const local = i * 0.05, at = motionAt(m, i / 400, local);
      assert.ok(at.scale <= MOTION_SCALE + 1e-9, `${m} is never larger than the frames are decoded for`);
      const sin = Math.abs(Math.sin((at.rot * Math.PI) / 180)), cos = Math.cos((at.rot * Math.PI) / 180);
      assert.ok(at.scale * (cos - sin / aspect) >= 1 + 2 * Math.abs(at.dx) - 1e-9, `${m} shows a side edge at ${local} s`);
      assert.ok(at.scale * (cos - sin * aspect) >= 1 + 2 * Math.abs(at.dy) - 1e-9, `${m} shows a top edge at ${local} s`);
    }
  };

  it("has many of each, every one named, grouped and drawn", () => {
    assert.ok(TRANSITIONS.length >= 28 && LOOKS.length >= 19 && MOTIONS.length >= 10 && CLIP_AMOUNTS.length >= 10 && STICKERS.length >= 50);
    const panels = src("components/edit/panels.tsx");
    const part = (from: string, to: string) => panels.slice(panels.indexOf(from), panels.indexOf(to, panels.indexOf(from)));
    const names = part("export const TRANSITION_NAME", "export const TRANSITION_GROUPS"), groups = part("export const TRANSITION_GROUPS", "const MOTION_NAME");
    for (const k of TRANSITIONS) {
      assert.match(names, new RegExp(`\\b${k}: "`), `${k} has a name`);
      assert.equal(groups.split(`"${k}"`).length - 1, 1, `${k} is in one family`);
    }
    const looks = part("const LOOK_GROUPS", "/** A family of tiles");
    for (const l of LOOKS) assert.equal(looks.split(`"${l}"`).length - 1, 1, `the ${l} filter is in one family`);
    const effects = part("const EFFECT_GROUPS", "const LOOK_GROUPS");
    for (const k of CLIP_AMOUNTS) assert.equal(effects.split(`"${k}"`).length - 1, 1, `the ${k} effect has one tile`);
    for (const m of MOTIONS) if (m !== "none") assert.equal(effects.split(`"${m}"`).length - 1, 1, `the ${m} movement has one tile`);
    // and each amount can be set by hand in the properties
    for (const k of CLIP_AMOUNTS) assert.match(panels, new RegExp(`field="${k}"`), `${k} has a row in the properties`);
    for (const l of LOOKS) assert.ok(l in LOOK_FILTER && LOOK_NAME[l], `${l} has a filter and a name`);
    assert.equal(new Set(Object.values(LOOK_NAME)).size, LOOKS.length);
    assert.deepEqual(Object.keys(STICKER_DEFS).sort(), [...STICKERS].sort());
    for (const id of STICKERS) assert.ok(STICKER_GROUPS.includes(STICKER_DEFS[id].group) && STICKER_DEFS[id].aspect > 0);
    assert.equal(new Set(STICKERS.map((id) => STICKER_DEFS[id].name)).size, STICKERS.length, "no two stickers share a name");
  });

  it("draws every transition and every effect with the canvas alone: no shader, no picture file, nothing random", () => {
    const compose = src("studio/edit/compose.ts");
    assert.doesNotMatch(compose, /Math\.random|Date\.now|performance\.now|webgl|glsl|fetch\(|new Image/i);
    assert.doesNotMatch(src("studio/edit/stickers.ts"), /drawImage|new Image|fetch\(|url\(|Math\.random/);
    // washes keep black black (the bars beside a fitted clip stay black)
    for (const w of Object.values(LOOK_WASH)) assert.ok(["soft-light", "overlay", "multiply"].includes(w![1]) && w![2] > 0 && w![2] <= 1);
    // every size in a filter is a share of the frame: twice the frame, twice the blur
    assert.equal(clipFilter({ look: "none", brightness: 0, contrast: 0, saturation: 0, blur: 0.5 }, 2160), "blur(12.96px)");
    assert.doesNotMatch(compose.slice(compose.indexOf("function drawLayer"), compose.indexOf("function drawTitle")).replace(/Math\.max\((1|0\.5), /g, ""), /blur\(\d|lineWidth = \d|\+ \d+\)px/, "no size in pixels");
    const calls: string[] = [];
    const fake = (): unknown => new Proxy(function () {}, { get: (_t, prop) => (prop === "measureText" ? () => ({ width: 10 }) : prop === Symbol.toPrimitive ? () => "" : (...a: unknown[]) => (calls.push(String(prop) + a.length), fake())), set: () => true, apply: () => fake() });
    const g = fake() as CanvasRenderingContext2D;
    const p = twoClips();
    const on = Object.fromEntries(CLIP_AMOUNTS.map((k) => [k, 0.7]));
    const layer = (i: number, motion: (typeof MOTIONS)[number]) => ({ image: {} as CanvasImageSource, width: 1920, height: 1080, clip: { ...p.clips[i], ...on, look: "golden" as const, motion }, local: 1.3, duration: 6, src: 1.3 });
    const scene = { titles: [], overlays: [], pictures: new Map(), t: 1.3, families: { serif: "serif", sans: "sans-serif" } };
    for (const kind of TRANSITIONS)
      for (const progress of [0, 0.31, 0.5, 0.77, 1]) {
        const n = calls.length;
        drawFrame(g, 1280, 720, { ...scene, layers: [layer(0, "shake"), layer(1, "sway")], mix: { kind, progress } });
        assert.ok(calls.length > n + 4, `${kind} draws at ${progress}`);
      }
    for (const m of MOTIONS) assert.equal(drawFrame(g, 720, 1280, { ...scene, layers: [layer(0, m)], mix: null }).length, 1);
  });

  it("moves a clip without ever showing its edge, in a wide frame and a tall one", () => {
    for (const m of MOTIONS) for (const aspect of [16 / 9, 9 / 16, 1]) cover(m, aspect);
    // the rhythmic ones go by the seconds, so a long clip does not move slower
    assert.notDeepEqual(motionAt("shake", 0.5, 1), motionAt("shake", 0.5, 1.1));
    assert.deepEqual(motionAt("pulse", 0.2, 0.75).scale, motionAt("pulse", 0.9, 1.5).scale);
    assert.ok(motionAt("panUp", 0).dy > 0 && motionAt("panUp", 1).dy < 0 && motionAt("panDown", 1).dy > 0);
  });

  it("keeps the new effects in the edit: set, limited, saved, and read from an older project", () => {
    let p = twoClips();
    const id = p.clips[0].id;
    p = applyEdit(p, { type: "clip", id, patch: { glow: 0.5, leak: 7, bars: -2, scan: 0.25, split: 0.4, dust: 1, focus: 0.3, motion: "pulse", look: "noir" } });
    const c = p.clips[0];
    assert.deepEqual([c.glow, c.leak, c.bars, c.scan, c.split, c.dust, c.focus, c.motion, c.look], [0.5, 1, 0, 0.25, 0.4, 1, 0.3, "pulse", "noir"]);
    assert.ok(hasEffects(c) && !hasEffects(p.clips[1]));
    assert.equal(applyEdit(p, { type: "clip", id, patch: { look: "sparkly" as never, motion: "wobble" as never } }), p);
    assert.equal(applyEdit(p, { type: "transition", id: p.clips[1].id, kind: "vortex" as never }), p);
    p = applyEdit(p, { type: "transition", id: p.clips[1].id, kind: "glitch" });
    assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))), p);
    assert.throws(() => validateProject({ ...JSON.parse(JSON.stringify(p)), clips: [{ ...p.clips[0], glow: 1.5 }, p.clips[1]] }), /glow/);
    // a version 3 project (before the new effects) reads with each of them off
    const v3 = JSON.parse(JSON.stringify(applyEdit(twoClips(), { type: "transition", id: 2, kind: "wipe" }))) as { v: number; sounds?: unknown; markers?: unknown; clips: Record<string, unknown>[] };
    v3.v = 3;
    delete v3.sounds;
    delete v3.markers;
    for (const x of v3.clips) for (const k of ["glow", "leak", "bars", "scan", "split", "dust", "focus"]) delete x[k];
    const read3 = validateProject(v3);
    assert.equal(read3.v, 5);
    assert.deepEqual(read3, applyEdit(twoClips(), { type: "transition", id: 2, kind: "wipe" }));
    // the two that were there first keep their names in a saved project
    assert.ok(TRANSITIONS.includes("wipe") && TRANSITIONS.includes("slide"));
  });

  it("lets go of the canvases it drew aside on", () => {
    assert.match(src("studio/edit/player.ts"), /dispose\(\) \{[\s\S]{0,200}dropScratch\(\)/);
    assert.match(src("studio/edit/exporter.ts"), /finally \{[\s\S]{0,300}dropScratch\(\)/);
  });
});

describe("toasts and the typeface (ADR-017, 2026-12-03)", () => {
  const wrapper = read("src/components/ui/toast.tsx");
  const page = read("src/components/edit/EditorPage.tsx");
  const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
  const sources = (dir: string): string[] => readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(path.join(dir, e.name)) : /\.(ts|tsx|css)$/.test(e.name) ? [path.join(dir, e.name)] : []));

  it("uses Sileo through one file, pinned, with the id it reads still there", () => {
    assert.match(pkg.dependencies.sileo, /^\d+\.\d+\.\d+$/, "sileo is pinned to one version");
    assert.match(pkg.dependencies.motion, /^\d+\.\d+\.\d+$/, "motion (Sileo's springs, and the switch that skips them) is pinned");
    // `motion` is also the landing page's scroll reveal (docs/studio/LANDING.md, the owner's request, 2026-12-03): that one file
    // may import it. Sileo and Sonner stay behind the toast wrapper, and `motion` stays out of every other file.
    const landingReveal = path.join("src", "components", "landing", "Reveal.tsx");
    for (const f of sources("src")) {
      if (f === path.join("src", "components", "ui", "toast.tsx") || f.endsWith(".test.ts")) continue;
      assert.doesNotMatch(read(f), /from "(sileo|sonner)(\/[^"]*)?"/, `${f} imports a toast package itself`);
      if (f !== landingReveal) assert.doesNotMatch(read(f), /from "motion(\/[^"]*)?"/, `${f} imports motion itself`);
    }
    // its typed options have no id, but it reads one; without it every toast would replace the last
    assert.match(read("node_modules/sileo/dist/index.mjs"), /merged\.id\) != null \? _merged_id : "sileo-default"/, "Sileo still reads an id (check ui/toast.tsx before changing its version)");
    assert.match(wrapper, /id: s\.id,/);
  });

  it("gives every kind of toast one of the app's icons, its words as written, and a way to go", () => {
    const tones = ["loading", "success", "info", "warning", "error", "action"];
    const icons = /const ICON: Record<ToastTone, Icon> = \{([^}]*)\}/.exec(wrapper)?.[1] ?? "";
    for (const t of tones) assert.match(icons, new RegExp(`\\b${t}: \\w+Icon\\b`), `${t} has an icon`);
    assert.match(wrapper, /import \{[^}]*\} from "@\/components\/ui\/icons";/, "from the one icon set (RULES 16a)");
    assert.match(wrapper, /icon: <I /, "Sileo's own icons are never drawn");
    assert.match(wrapper, /title: "normal-case!/, "a title is not capitalised word by word");
    // an error stays until it is dismissed, and a toast that stays has a button to dismiss it
    assert.match(wrapper, /error: "stay"/);
    assert.match(wrapper, /label: "Dismiss", onClick: \(\) => sileo\.dismiss\(s\.id\)/);
    // work in hand never goes by itself
    assert.match(wrapper, /s\.tone === "loading" \? null/);
  });

  it("holds still when less motion is asked for", () => {
    assert.match(wrapper, /<MotionConfig skipAnimations=\{still\}>/, "the springs are skipped");
    assert.match(wrapper, /motion-reduce:\*\*:transition-none!/, "and the transitions are off");
    assert.match(wrapper, /prefers-reduced-motion: reduce/);
  });

  it("says everything in the editor as a title of a few words and a detail", () => {
    assert.doesNotMatch(page, /setNotice\((["`]|e instanceof)/, "no notice is a bare sentence");
    const said = [...page.matchAll(/say\("(\w+)", (?:"([^"]+)"|`([^`]+)`|[^,]+ \? "([^"]+)" : "([^"]+)")/g)];
    assert.ok(said.length >= 12, `found ${said.length}`);
    for (const m of said) {
      assert.ok(["success", "info", "warning", "error"].includes(m[1]), m[1]);
      // a number or a plural put into a title counts as a character or two
      for (const title of m.slice(2).filter(Boolean).map((t) => t.replace(/\$\{[^}]*\}/g, "0"))) assert.ok(title.length <= 36 && !/[.:]$/.test(title), `"${title}" is a title: short, no full stop`);
    }
    for (const m of page.matchAll(/failed\("([^"]+)", e\)/g)) assert.ok(m[1].length <= 36, m[1]);
    // an export's toast is shown once while it runs: its progress line redraws alone
    assert.match(page, /if \(was === "running"\) return;/);
    assert.match(page, /detail: <ExportProgressLine at=\{exportAt\} \/>/);
    assert.match(page, /useEffect\(\(\) => \(\) => toast\.clear\(\), \[\]\)/, "leaving the page takes its toasts with it");
  });

  it("sets the whole app in Geist, built into the site", () => {
    const css = read("src/app/globals.css");
    assert.match(css, /--font-sans: var\(--font-geist-sans\), ui-sans-serif, system-ui, sans-serif;/);
    assert.match(css, /--font-mono: var\(--font-geist-mono\);/);
    assert.doesNotMatch(css, /Arial|Helvetica/);
    const layout = read("src/app/layout.tsx");
    assert.match(layout, /import \{ Geist, Geist_Mono, Playfair_Display \} from "next\/font\/google";/, "next/font builds them in: the browser fetches nothing from elsewhere");
    assert.doesNotMatch(layout + css, /fonts\.googleapis|fonts\.gstatic|@import url\(/);
    const assets = read("ASSETS.md");
    for (const w of ["sileo", "0.1.6", "motion", "12.43.0"]) assert.ok(assets.includes(w), `ASSETS.md records ${w}`);
  });
});

describe("edit: stage D (timeline tools, layers and sound, title animation, templates, output; 2026-12-03)", () => {
  const src = (f: string) => read("src", ...f.split("/"));
  const VOICE = hex("voice");
  const voice: AudioMedia = { kind: "audio", name: "Voice-over 1", bytes: 9, duration: 4 };
  const frameOf = (c: Parameters<typeof clipSrc>[0], local: number, fps = 30) => Math.floor(clipSrc(c, local) * fps + 1e-6);

  it("ramps a clip's speed without changing its length, and finds its way back", () => {
    for (const r of RAMPS) {
      assert.ok(Math.abs(rampAt(r, 0)) < 1e-12 && Math.abs(rampAt(r, 1) - 1) < 1e-12, `${r} starts at its start and ends at its end`);
      let last = -1;
      for (let i = 0; i <= 200; i++) {
        const u = rampAt(r, i / 200);
        assert.ok(u > last, `${r} always moves on`);
        last = u;
        assert.ok(rampSpeed(r, i / 200) > 0.25, `${r} never stops`);
        assert.ok(Math.abs(rampInverse(r, u) - i / 200) < 1e-6, `${r} can be undone`);
      }
    }
    assert.ok(rampSpeed("hero", 0) > 1.5 && rampSpeed("hero", 0.5) < 0.5, "hero: fast, slow in the middle");
    assert.ok(rampSpeed("surge", 0.5) > 1.5 && rampSpeed("speedUp", 1) > rampSpeed("speedUp", 0));
    let p = twoClips();
    const before = totalLength(p);
    p = applyEdit(p, { type: "clip", id: 1, patch: { ramp: "hero" } });
    assert.equal(totalLength(p), before, "a ramp keeps the clip's length");
    assert.equal(applyEdit(p, { type: "clip", id: 1, patch: { ramp: "wobble" as never } }), p);
    // a ramped clip is not cut in two (each part would ramp on its own), and not frozen
    assert.equal(applyEdit(p, { type: "split", at: 3 }), p);
    assert.equal(applyEdit(p, { type: "freeze", at: 3 }), p);
    // keyframes stay on their picture: a key time maps to the timeline and back
    const c = p.clips[0];
    for (const local of [0.5, 2, 4.5]) assert.ok(Math.abs((clipLocal(c, clipSrc(c, local)) ?? -1) - local) < 1e-4);
  });

  it("plays a reversed clip's own frames in the opposite order, and cuts it the right way round", () => {
    let p = twoClips();
    p = applyEdit(p, { type: "trim", id: 1, in: 1, out: 4 });
    const fwd = p.clips[0];
    p = applyEdit(p, { type: "clip", id: 1, patch: { reverse: true } });
    const rev = p.clips[0];
    assert.equal(rev.reverse, true);
    const n = 90;
    const a = Array.from({ length: n }, (_, i) => frameOf(fwd, i / 30)), b = Array.from({ length: n }, (_, i) => frameOf(rev, i / 30));
    assert.deepEqual(b, [...a].reverse(), "the same frames, last first");
    assert.equal(a[0], 30);
    assert.equal(b[0], 119);
    // split at 1 s: the first part on the timeline is the last second of the slice
    const cut = applyEdit(p, { type: "split", at: 1 });
    assert.deepEqual([cut.clips[0].in, cut.clips[0].out, cut.clips[1].in, cut.clips[1].out], [3, 4, 1, 3]);
    assert.ok(cut.clips[0].reverse && cut.clips[1].reverse);
    assert.equal(totalLength(cut), totalLength(p));
    // key times map both ways on a reversed clip too
    assert.ok(Math.abs((clipLocal(rev, clipSrc(rev, 1.25)) ?? -1) - 1.25) < 1e-3);
  });

  it("freezes the frame at the playhead: the clip is cut and a still held in the cut", () => {
    const p0 = twoClips();
    const p = applyEdit(p0, { type: "freeze", at: 2 });
    assert.equal(p.clips.length, 4);
    const [a, still, b] = p.clips;
    assert.deepEqual([a.in, a.out, still.in, still.out, still.hold, b.in, b.out], [0, 2, 2, 2, 2, 2, 6]);
    assert.equal(totalLength(p), totalLength(p0) + 2);
    assert.equal(frameOf(still, 0), frameOf(still, 1.9), "one picture all the way");
    assert.equal(frameOf(still, 0.7), 60);
    assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))), p);
    // its length is its hold: set, limited; a trim does nothing to it; it splits into two shorter ones
    const longer = applyEdit(p, { type: "clip", id: still.id, patch: { hold: 99, speed: 3, reverse: true } });
    assert.deepEqual([longer.clips[1].hold, longer.clips[1].speed, longer.clips[1].reverse], [EDIT_LIMITS.holdMax, 1, false]);
    assert.equal(applyEdit(p, { type: "trim", id: still.id, in: 0, out: 5 }), p);
    const two = applyEdit(p, { type: "split", at: 3 });
    assert.deepEqual([two.clips[1].hold, two.clips[2].hold], [1, 1]);
    assert.equal(applyEdit(p, { type: "freeze", at: 2.5 }), p, "not a freeze of a freeze");
    // too near a clip's start to cut it: the still goes before it
    const early = applyEdit(p0, { type: "freeze", at: 0, seconds: 1 });
    assert.deepEqual([early.clips.length, early.clips[0].hold, early.clips[1].id], [3, 1, 1]);
    assert.throws(() => validateProject({ ...JSON.parse(JSON.stringify(p)), clips: [a, { ...still, speed: 2 }, b, p.clips[3]] }), /freeze frame/);
  });

  it("crops a clip's picture, leaving some of it", () => {
    let p = twoClips();
    p = applyEdit(p, { type: "clip", id: 1, patch: { cropL: 0.2, cropT: 0.1 } });
    assert.deepEqual([p.clips[0].cropL, p.clips[0].cropT], [0.2, 0.1]);
    p = applyEdit(p, { type: "clip", id: 1, patch: { cropR: 5 } });
    assert.ok(Math.abs(p.clips[0].cropR - 0.7) < 1e-9, "both sides together stop at the limit");
    assert.throws(() => validateProject({ ...JSON.parse(JSON.stringify(p)), clips: [{ ...p.clips[0], cropL: 0.6, cropR: 0.6 }, p.clips[1]] }), /crop/);
    const compose = src("studio/edit/compose.ts");
    assert.match(compose, /fitRect\(c\.fit, L\.width \* keepW, L\.height \* keepH, W, H\)/, "what is left is what is fitted");
    assert.match(compose, /to\.drawImage\(L\.image, L\.width \* c\.cropL, L\.height \* c\.cropT,/);
  });

  it("keeps markers in order, one to a frame, on and off", () => {
    let p = twoClips();
    for (const at of [5, 1, 3.004]) p = applyEdit(p, { type: "marker", at, op: "toggle" });
    assert.deepEqual(p.markers, [1, 3, 5]);
    assert.equal(applyEdit(p, { type: "marker", at: 3.01, op: "add" }), p, "one is there already");
    p = applyEdit(p, { type: "marker", at: 3, op: "toggle" });
    assert.deepEqual(p.markers, [1, 5]);
    assert.equal(applyEdit(p, { type: "marker", at: 9, op: "remove" }), p);
    assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))), p);
    assert.throws(() => validateProject({ ...JSON.parse(JSON.stringify(p)), markers: [5, 1] }), /order/);
    assert.deepEqual(applyEdit(p, { type: "clearMarkers" }).markers, []);
  });

  it("brings a title in and out in ten ways; a fade is what it always was", () => {
    assert.equal(TITLE_ANIMS.length, 10);
    let p = applyEdit(twoClips(), { type: "addTitle", at: 1 });
    const t = p.titles[0];
    assert.deepEqual([t.animIn, t.animOut], ["fade", "fade"]);
    for (const at of [1, 1.1, 1.3, 2, 3.4, 3.49]) assert.ok(Math.abs(titlePose(t, at).alpha - titleAlpha(t, at)) < 1e-12);
    for (const k of TITLE_ANIMS) {
      const x = { ...t, animIn: k, animOut: k };
      const rest = titlePose(x, 2.2);
      assert.deepEqual(rest, { alpha: 1, dx: 0, dy: 0, scale: 1, blur: 0, chars: 1 }, `${k}: at rest in the middle`);
      assert.equal(titlePose(x, 0.5).alpha, 0, "nothing before it starts");
    }
    const pose = (k: (typeof TITLE_ANIMS)[number], at: number) => titlePose({ ...t, animIn: k, animOut: k }, at);
    assert.ok(pose("slideUp", 1.05).dy > 0 && pose("slideUp", 3.47).dy < 0, "comes up from below, leaves upwards");
    assert.ok(pose("slideLeft", 1.05).dx > 0 && pose("slideRight", 1.05).dx < 0);
    assert.ok(Math.max(...Array.from({ length: 40 }, (_, i) => pose("pop", 1 + i / 80).scale)) > 1.02, "a pop overshoots");
    assert.ok(pose("zoom", 1.05).scale > 1.3 && pose("blur", 1.05).blur > 0.01);
    assert.ok(pose("type", 1.2).chars > 0 && pose("type", 1.2).chars < 1 && pose("type", 1.2).alpha === 1);
    p = applyEdit(p, { type: "title", id: t.id, patch: { animIn: "pop", animOut: "wobble" as never } });
    assert.deepEqual([p.titles[0].animIn, p.titles[0].animOut], ["pop", "fade"]);
    assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))), p);
    const compose = src("studio/edit/compose.ts");
    assert.match(compose, /keep\(drawTitle\(g, W, H, title, titlePose\(title, t\), t, s\.families\)\)/);
    assert.match(compose, /Array\.from\(title\.text\)/, "typed out by letters, not by bytes");
  });

  it("lays a recording over the picture: a second video layer, never longer than what is left of it", () => {
    let p = twoClips();
    p = applyEdit(p, { type: "addOverlay", at: 2, overlay: { kind: "video", media: B, info: vB } });
    const o = p.overlays[0];
    assert.deepEqual([o.kind, o.media, o.start, o.end, o.in, o.sticker], ["video", B, 2, 10, 0, null]);
    assert.ok(o.transform.x > 0 && o.transform.y > 0, "in the bottom right corner");
    p = applyEdit(p, { type: "overlay", id: o.id, patch: { in: 5 } });
    assert.deepEqual([p.overlays[0].in, p.overlays[0].end - p.overlays[0].start], [5, 3]);
    p = applyEdit(p, { type: "overlay", id: o.id, patch: { end: 60 } });
    assert.equal(p.overlays[0].end - p.overlays[0].start, 3);
    assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))), p);
    assert.throws(() => validateProject({ ...JSON.parse(JSON.stringify(p)), overlays: [{ ...p.overlays[0], end: 40 }] }), /longer than its recording/);
    assert.throws(() => validateProject({ ...JSON.parse(JSON.stringify(p)), overlays: [{ ...p.overlays[0], media: SONG }] }));
    for (let i = 0; i < 5; i++) p = applyEdit(p, { type: "addOverlay", at: 0, overlay: { kind: "video", media: A, info: vA } });
    assert.equal(p.overlays.filter((x) => x.kind === "video").length, EDIT_LIMITS.videoOverlays);
    // copied and pasted like a logo; the recording it shows stays in the project when its clip is deleted
    const gone = applyEdit(p, { type: "removeMany", refs: [{ kind: "clip", id: 2 }] });
    assert.ok(gone.media[B], "still used by the layer");
    // the player and the export decode only what is a picture as a picture
    for (const f of ["studio/edit/player.ts", "studio/edit/exporter.ts"]) assert.match(src(f), /o\.kind === "image" && o\.media \? \[o\.media\]/);
  });

  it("mixes other sounds with the music: a voice-over, another song, each from its place", () => {
    let p = applyEdit(twoClips(), { type: "setMusic", media: SONG, info: song });
    p = applyEdit(p, { type: "addSound", at: 3, kind: "voice", media: VOICE, info: voice });
    const s = p.sounds[0];
    assert.deepEqual([s.kind, s.start, s.end, s.offset, s.volume], ["voice", 3, 7, 0, 1]);
    p = applyEdit(p, { type: "sound", id: s.id, patch: { volume: 0.5, offset: 1, fadeOut: 0.5 } });
    assert.deepEqual([p.sounds[0].volume, p.sounds[0].offset, p.sounds[0].end - p.sounds[0].start], [0.5, 1, 3], "never longer than what is left of its file");
    // moved (both ends, as a drag on the timeline does) to where the video ends before it does
    p = applyEdit(p, { type: "sound", id: s.id, patch: { start: 12.5, end: 15.5 } });
    const parts = soundParts(p, totalLength(p));
    assert.equal(parts.length, 2);
    assert.deepEqual([parts[0].media, parts[0].at, parts[0].length], [SONG, 0, 14]);
    assert.deepEqual([parts[1].media, parts[1].at, parts[1].offset, parts[1].length], [VOICE, 12.5, 1, 1.5], "nothing sounds past the end of the picture");
    assert.equal(parts[1].curve[parts[1].curve.length - 1].v, 0, "it fades out by the end");
    assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))), p);
    assert.throws(() => validateProject({ ...JSON.parse(JSON.stringify(p)), sounds: [{ ...p.sounds[0], media: A }] }), /audio/);
    for (let i = 0; i < 12; i++) p = applyEdit(p, { type: "addSound", at: i, kind: "sound", media: SONG, info: song });
    assert.equal(p.sounds.length, EDIT_LIMITS.sounds);
    const quiet = applyEdit(p, { type: "removeMany", refs: [], music: true, sounds: p.sounds.map((x) => x.id) });
    assert.deepEqual([quiet.music, quiet.sounds.length, Object.keys(quiet.media).sort()], [null, 0, [A, B].sort()]);
    // the preview and the export mix from the one list
    for (const f of ["studio/edit/player.ts", "studio/edit/exporter.ts"]) assert.match(src(f), /soundParts\(p, total\)/);
    // a voice-over is recorded by the browser and kept like a song: nothing is sent anywhere
    const rec = src("studio/edit/voice.ts");
    assert.match(rec, /getUserMedia\(\{ audio:/);
    assert.doesNotMatch(rec, /fetch\(|XMLHttpRequest|WebSocket|sendBeacon|RTCPeerConnection/);
    assert.match(src("components/edit/EditorPage.tsx"), /const info = await probeMusic\(blob, `Voice-over/, "checked before it is used, like a song");
    assert.match(src("components/edit/EditorPage.tsx"), /play\(\{ silent: true \}\)/, "the edit plays silently while it is recorded");
  });

  it("applies a template in one step, to what is there, and never piles titles up", () => {
    assert.ok(TEMPLATES.length >= 8);
    assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
    let base = twoClips();
    base = applyEdit(base, { type: "addClip", media: A, info: vA });
    base = applyEdit(base, { type: "clip", id: 1, patch: { speed: 2, cropL: 0.1 } });
    base = applyEdit(base, { type: "addOverlay", at: 1, overlay: { kind: "sticker", sticker: "star" } });
    base = applyEdit(base, { type: "setMusic", media: SONG, info: song });
    for (const t of TEMPLATES) {
      const p = applyEdit(base, { type: "applyTemplate", template: t });
      assert.notEqual(p, base, t.id);
      assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))), p, `${t.id} leaves a project that reads back`);
      assert.ok(p.clips.every((c) => c.look === t.look), `${t.id} sets every clip's filter`);
      assert.deepEqual(p.clips.map((c) => c.transition?.kind ?? null), [null, t.cuts[0], t.cuts[1 % t.cuts.length]]);
      assert.equal(p.frame, t.frame ?? base.frame);
      assert.deepEqual([p.clips[0].speed, p.clips[0].cropL, p.clips[0].in, p.clips[0].out], [2, 0.1, 0, 6], "what was cut, its speed and its crop are kept");
      assert.deepEqual([p.overlays, p.music], [base.overlays, base.music]);
      assert.equal(p.titles.length, t.titles.length);
      assert.ok(p.titles.every((x) => x.end <= totalLength(p) + 1e-9 && x.end > x.start));
      // again: the same edit, so not another undo step; another template keeps the titles there are
      assert.equal(applyEdit(p, { type: "applyTemplate", template: t }), p);
      const other = applyEdit(p, { type: "applyTemplate", template: TEMPLATES[(TEMPLATES.indexOf(t) + 1) % TEMPLATES.length] });
      assert.equal(other.titles.length, p.titles.length || other.titles.length);
      if (p.titles.length) assert.deepEqual(other.titles, p.titles);
    }
    assert.equal(applyEdit(emptyProject(), { type: "applyTemplate", template: TEMPLATES[0] }).clips.length, 0, "nothing to dress");
    assert.equal(applyEdit(base, { type: "applyTemplate", template: { ...TEMPLATES[0], look: "sparkly" } as unknown as Template }), base);
    // a template is a recipe of the editor's own things: no file, nothing fetched
    assert.doesNotMatch(src("studio/edit/templates.ts"), /fetch\(|url\(|import\(|\.png|\.jpg|\.mp3|\.mp4|https?:/);
    assert.equal(previewPlan(base, "all", 1, 4)?.stretch?.to, Math.min(totalLength(base), PREVIEW_ALL_MAX));
  });

  it("reads a version 4 project with everything new at rest", () => {
    let p = applyEdit(twoClips(), { type: "addTitle", at: 1 });
    p = applyEdit(p, { type: "addOverlay", at: 1, overlay: { kind: "sticker", sticker: "star" } });
    const v4 = JSON.parse(JSON.stringify(p)) as { v: number; sounds?: unknown; markers?: unknown; clips: Record<string, unknown>[]; titles: Record<string, unknown>[]; overlays: Record<string, unknown>[] };
    v4.v = 4;
    delete v4.sounds;
    delete v4.markers;
    for (const c of v4.clips) for (const k of ["reverse", "hold", "ramp", "cropL", "cropT", "cropR", "cropB"]) delete c[k];
    for (const t of v4.titles) for (const k of ["animIn", "animOut"]) delete t[k];
    for (const o of v4.overlays) delete o.in;
    assert.deepEqual(validateProject(v4), p);
    assert.throws(() => validateProject({ ...JSON.parse(JSON.stringify(p)), v: 4 }), /unknown fields/, "a version 4 project with version 5's fields is not one");
  });

  it("writes a GIF that reads back: its colours, its packing, its times", () => {
    // a small picture with a gradient and flat areas
    const W = 24, H = 16;
    const rgba = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        rgba[i] = x < 12 ? 255 : Math.round((x / W) * 255);
        rgba[i + 1] = Math.round((y / H) * 255);
        rgba[i + 2] = x < 12 ? 0 : 200;
        rgba[i + 3] = 255;
      }
    const pal = palette(rgba, W * H);
    const idx = indexFrame(rgba, W, H, pal);
    const { colors } = pal;
    // every pixel's colour is near its own (a coarse colour is 8 levels wide, and the dither moves it up to 2)
    for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) assert.ok(Math.abs(colors[idx[i] * 3 + c] - rgba[i * 4 + c]) <= 24, `pixel ${i}`);
    // the packing, unpacked by a reader written here
    const unpack = (data: Uint8Array): number[] => {
      const bytes: number[] = [];
      for (let p = 0; data[p]; p += data[p] + 1) for (let k = 1; k <= data[p]; k++) bytes.push(data[p + k]);
      const out: number[] = [];
      let table: number[][] = [], size = 9, acc = 0, bits = 0, prev: number[] | null = null;
      const reset = () => {
        table = Array.from({ length: 258 }, (_, i) => [i]);
        size = 9;
        prev = null;
      };
      reset();
      for (const b of bytes) {
        acc |= b << bits;
        bits += 8;
        while (bits >= size) {
          const code = acc & ((1 << size) - 1);
          acc >>>= size;
          bits -= size;
          if (code === 256) {
            reset();
            continue;
          }
          if (code === 257) return out;
          const entry: number[] = code < table.length ? table[code] : [...prev!, prev![0]];
          out.push(...entry);
          if (prev) {
            table.push([...prev, entry[0]]);
            if (table.length === 1 << size && size < 12) size++;
          }
          prev = entry;
        }
      }
      return out;
    };
    assert.deepEqual(unpack(lzw(idx)), [...idx]);
    // a long run of varied values fills the table and clears it, and still reads back
    const rnd = (() => {
      let v = 7;
      return () => (v = (v * 1103515245 + 12345) & 0x7fffffff) & 255;
    })();
    const long = Uint8Array.from({ length: 30000 }, rnd);
    assert.deepEqual(unpack(lzw(long)), [...long]);
    const gif = new GifWriter(W, H);
    gif.add(rgba, gifDelay(0, 12));
    gif.add(rgba, gifDelay(1, 12));
    assert.equal(gif.frames.count, 2);
    assert.ok(gif.bytes > 800);
    // twelve frames a second in hundredths of a second: 8 or 9 each, a hundred in a second
    assert.equal(Array.from({ length: 12 }, (_, i) => gifDelay(i, 12)).reduce((a, b) => a + b, 0), 100);
    assert.equal(Array.from({ length: 15 }, (_, i) => gifDelay(i, 15)).reduce((a, b) => a + b, 0), 100);
    const g = src("studio/edit/gif.ts");
    assert.doesNotMatch(g, /Math\.random|import .* from "(?!\.)/, "nothing random, no library");
  });

  it("exports four formats, each named for what it is, and says what each cannot do", () => {
    const ex = src("studio/edit/exporter.ts");
    assert.match(ex, /export const EXPORT_FORMATS = \["mp4", "webm", "gif", "png"\] as const;/);
    for (const w of ["WebMOutputFormat", "new GifWriter(W, H)", 'canvas.toBlob(r, "image/png")', "GIF_MAX_SECONDS"]) assert.ok(ex.includes(w), w);
    assert.match(ex, /no sound, 256 colours a frame/);
    assert.match(ex, /not every phone or app plays it/);
    const p = twoClips();
    assert.equal(editFileName(p, { width: 640, height: 360 }, "gif", 12), "studio-edit-640x360-12fps-14s.gif");
    assert.equal(editFileName(p, undefined, "webm"), "studio-edit-1920x1080-30fps-14s.webm");
    assert.equal(editFileName(p), "studio-edit-1920x1080-30fps-14s.mp4");
    // a reversed clip is exported a few frames at a time (one decoder pass each), not a seek for every frame
    const media = src("studio/edit/media.ts");
    assert.match(media, /times\[0\] > times\[times\.length - 1\] \+ 1e-9 \? backAt\(times\)/);
    assert.match(src("studio/edit/player.ts"), /c\.hold > 0 \? still\(frames, c\.in\) : c\.reverse \? backward\(frames, src, c\.in\) : forward\(frames, src, c\.out\)/);
  });

  it("snaps dragged things to edges and markers, with a way past, and lists what is new in the interface", () => {
    const tl = src("components/edit/Timeline.tsx");
    assert.match(tl, /if \(!snapping \|\| e\.altKey\) return null;/, "Alt lets a drag go freely");
    assert.match(tl, /out\.push\(\.\.\.project\.markers\);/);
    assert.match(tl, /for \(const sm of clipSeams\(project\)\) out\.push\(sm\.from, sm\.to\);/, "the edges of clips");
    assert.match(tl, /data-snap-guide/);
    assert.match(tl, /const tail = \(drag\.edge === "out"\) !== c\.reverse;/, "a reversed clip is trimmed from the right end");
    assert.match(tl, /tileAt\(thumbs\.times, clipSrc\(clip, x \/ pps\)\)/, "its pictures run the way it plays");
    const page = src("components/edit/EditorPage.tsx");
    for (const w of ["data-freeze", "data-mark", "data-snap", "data-sound-input", "data-export-format", 'key === "f"', 'key === "m"', 'key === "n"']) assert.ok(page.includes(w), w);
    const panels = src("components/edit/panels.tsx");
    for (const w of ["data-templates", "data-voice-start", "data-voice-stop", "data-add-sound", "data-ramp", "data-direction", "data-crop-reset", "data-anim-in", "data-anim-out", "data-video-layers", 'data-inspector="sound"', "data-clear-markers"]) assert.ok(panels.includes(w), w);
    assert.match(panels, /What you record stays on this computer: it is never uploaded\./);
    for (const r of RAMPS) assert.match(panels, new RegExp(`\\b${r}: "`), `${r} has a name`);
    for (const a of TITLE_ANIMS) assert.match(panels, new RegExp(`\\b${a}: "`), `${a} has a name`);
  });
});
