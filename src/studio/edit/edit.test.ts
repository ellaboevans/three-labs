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
import { clipFilter, drawFrame, fitContain, fitCover, motionAt, MOTION_SCALE, overlaySize, pickBox, titleFontPx } from "./compose";
import { drawSticker, STICKER_DEFS } from "./stickers";
import { EDITOR_FONTS, EDITOR_LOGOS, EDITOR_MUSIC, EDITOR_PRIVACY } from "./credit";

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
    assert.throws(bad((o) => (o.v = 4)), /version/);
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

  it("loads only when the editor is opened", () => {
    const scene = read("src/components/StudioScene.tsx");
    assert.match(scene, /const EditorDialog = lazy\(\(\) => import\("\.\/edit\/EditorDialog"\)\);/);
    // nothing on the studio's main path imports the editor's code (a type-only import is erased)
    for (const f of [...files("src/components").filter((f) => !f.includes("/edit/")), ...files("src/studio").filter((f) => !f.includes("/edit/"))]) {
      // `edit/credit` is the one exception: plain sentences for "Privacy and credits", no code
      for (const m of read(f).matchAll(/^import\s+(type\s+)?[^;]*from\s+["']([^"']*(?:studio\/edit\/|\.\/edit\/|components\/edit\/)[^"']*)["']/gm)) assert.ok(m[1] || /studio\/edit\/credit$/.test(m[2]), `${f} imports the editor statically`);
    }
    const credit = read("src/studio/edit/credit.ts");
    assert.doesNotMatch(credit, /^import /m, "the credit file imports nothing");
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
    const d = read("src/components/edit/EditorDialog.tsx");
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
  const dialog = read("src/components/edit/EditorDialog.tsx");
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
    assert.match(timeline, /function Playhead\(\{ clock, pps \}/);
  });

  it("rests the studio behind the open editor, and starts the turntable again afterwards", () => {
    assert.match(read("src/components/StudioScene.tsx"), /tracing=\{rendering !== null \|\| editing !== null\}/);
    assert.match(read("src/studio/subject.tsx"), /if \(spin\) invalidate\(\);/);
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
    assert.equal(p.v, 3);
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
    assert.deepEqual(motionAt("none", 0.3), { scale: 1, dx: 0 });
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
    assert.match(src, /g\.filter = filter/);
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
    for (const c of v2.clips as Record<string, unknown>[]) {
      delete c.transform;
      delete c.keys;
    }
    const p = validateProject(v2);
    assert.deepEqual([p.v, p.overlays, p.clips[0].keys], [3, [], []]);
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
    (globalThis as { Path2D?: unknown }).Path2D ??= class { moveTo() {} lineTo() {} closePath() {} arc() {} bezierCurveTo() {} quadraticCurveTo() {} roundRect() {} };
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
