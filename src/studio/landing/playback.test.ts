/**
 * The landing page's video player, the parts with no DOM (src/components/landing/playback.ts): how times are written,
 * which key does what, and the speeds. And, read as text (the test build does not compile TSX), that the clip is still
 * fetched only when the visitor opens it (LANDING P1) and the player keeps its per-frame work out of React. Run by `npm test`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { RATES, SEEK_STEP, SEEK_STEP_LONG, formatTime, keyAction, nextRate, rateLabel, spokenTime } from "../../components/landing/playback";

const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

describe("player: times", () => {
  it("writes m:ss, and h:mm:ss only for a clip of an hour or more", () => {
    assert.equal(formatTime(0), "0:00");
    assert.equal(formatTime(5.99), "0:05");
    assert.equal(formatTime(6), "0:06");
    assert.equal(formatTime(61), "1:01");
    assert.equal(formatTime(600), "10:00");
    assert.equal(formatTime(59, 3600), "0:00:59", "the same width all through a long clip");
    assert.equal(formatTime(3725), "1:02:05");
  });
  it("never writes NaN, Infinity or a negative time", () => {
    for (const t of [NaN, Infinity, -Infinity, -3]) assert.equal(formatTime(t), "0:00");
    assert.equal(formatTime(3, NaN), "0:03");
  });
  it("speaks a time for a screen reader", () => {
    assert.equal(spokenTime(2.4, 6), "2 seconds of 6 seconds");
    assert.equal(spokenTime(1, 61), "1 second of 1 minute 1 second");
    assert.equal(spokenTime(0, 120), "0 seconds of 2 minutes");
  });
});

describe("player: speeds", () => {
  it("steps through the list and stops at its ends", () => {
    assert.equal(nextRate(1, 1), 1.25);
    assert.equal(nextRate(1, -1), 0.75);
    assert.equal(nextRate(2, 1), 2);
    assert.equal(nextRate(0.25, -1), 0.25);
    assert.equal(nextRate(1.1, 1), 1.25, "a speed off the list moves to its neighbour");
    assert.equal(nextRate(1.1, -1), 1);
  });
  it("offers normal speed, slowest first, and names it", () => {
    assert.ok(RATES.includes(1));
    assert.deepEqual([...RATES], [...RATES].sort((a, b) => a - b));
    assert.equal(rateLabel(1), "Normal");
    assert.equal(rateLabel(0.5), "0.5×");
  });
});

describe("player: keys", () => {
  it("maps the usual keys", () => {
    assert.deepEqual(keyAction({ key: " " }), { type: "toggle" });
    assert.deepEqual(keyAction({ key: "K" }), { type: "toggle" }, "with Shift or Caps Lock too");
    assert.deepEqual(keyAction({ key: "ArrowLeft" }), { type: "seekBy", seconds: -SEEK_STEP });
    assert.deepEqual(keyAction({ key: "l" }), { type: "seekBy", seconds: SEEK_STEP_LONG });
    assert.deepEqual(keyAction({ key: "." }), { type: "step", frames: 1 });
    assert.deepEqual(keyAction({ key: "End" }), { type: "seekTo", fraction: 1 });
    assert.deepEqual(keyAction({ key: "7" }), { type: "seekTo", fraction: 0.7 });
    assert.deepEqual(keyAction({ key: ">" }), { type: "rate", dir: 1 });
    assert.deepEqual(keyAction({ key: "m" }), { type: "mute" });
    assert.deepEqual(keyAction({ key: "f" }), { type: "fullscreen" });
  });
  it("leaves the browser's own shortcuts and unknown keys alone", () => {
    assert.equal(keyAction({ key: "f", metaKey: true }), null, "Cmd+F finds in the page");
    assert.equal(keyAction({ key: "r", ctrlKey: true }), null, "Ctrl+R reloads");
    assert.equal(keyAction({ key: "ArrowLeft", altKey: true }), null, "Alt+Left goes back");
    assert.equal(keyAction({ key: "Tab" }), null, "Tab moves focus");
    assert.equal(keyAction({ key: "Escape" }), null, "Escape closes the dialog");
    assert.equal(keyAction({ key: "x" }), null);
  });
});

describe("player: on the page", () => {
  const section = read("src/components/landing/VideoSection.tsx");
  const dialog = read("src/components/landing/VideoDialog.tsx");
  const player = read("src/components/landing/MediaPlayer.tsx");

  it("replaces the browser's player and fetches the clip only inside the dialog", () => {
    assert.doesNotMatch(section, /<video/, "the section has no <video> of its own");
    assert.match(section, /<VideoDialog \/>/);
    // the player (and its <video>) is only inside DialogContent, which Radix mounts only while open
    const content = dialog.slice(dialog.indexOf("<DialogContent"));
    assert.ok(dialog.indexOf("<MediaPlayer") > dialog.indexOf("<DialogContent"), "the player is inside the dialog's content");
    assert.match(content, /src=\{`\/landing\/\$\{CLIP\.file\}`\}/);
    assert.doesNotMatch(dialog.slice(0, dialog.indexOf("<DialogContent")), /CLIP\.file/, "the trigger shows only the poster");
  });

  it("does nothing per frame through React, and has no native controls", () => {
    const video = player.slice(player.indexOf("<video"), player.indexOf("/>", player.indexOf("<video")));
    assert.ok(video.length > 0);
    assert.doesNotMatch(video, /^\s+controls\b/m, "no native controls attribute");
    // the per-frame loop writes to the DOM; it sets no state
    const loop = player.slice(player.indexOf("const tick = () =>"), player.indexOf("id = requestAnimationFrame(tick);\n    return"));
    assert.ok(loop.length > 0);
    assert.doesNotMatch(loop, /\bset[A-Z]\w*\(/, "no setState in the frame loop");
    assert.match(player, /if \(!playing\) return;/, "the loop runs only while playing");
  });

  it("lets go of the clip when it closes", () => {
    assert.match(player, /removeAttribute\("src"\)/);
    assert.match(player, /exitPictureInPicture/);
    assert.match(player, /exitFullscreen/);
  });
});
