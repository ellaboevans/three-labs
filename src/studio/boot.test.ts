/**
 * The studio's front door (README 1a "Front door"): the loading screen's steps are the real stages in order,
 * the desktop check is one media query shared by the script and the stylesheet, and a phone is never given
 * the studio. Run by `npm test`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { BOOT_START, bootSentence, bootSteps, loaderShown, nextBoot, TOUCH_ONLY_QUERY, type BootStage, type BootState } from "./boot";
import { MOODS, MOOD_SPECS } from "./mood";

const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
const states = (s: BootState) => bootSteps(s).map((x) => x.state).join(" ");

describe("boot: the loading screen's steps", () => {
  it("goes code, room, set in order, one step under way at a time", () => {
    assert.equal(states(BOOT_START), "now next next");
    assert.equal(states({ stage: "share", mood: null }), "now next next");
    assert.equal(states({ stage: "room", mood: "noir" }), "done now next");
    assert.equal(states({ stage: "set", mood: "noir" }), "done done now");
    assert.equal(states({ stage: "ready", mood: "noir" }), "done done done");
  });

  it("names the room being loaded, and the shared setup when one is being read", () => {
    for (const m of MOODS) assert.equal(bootSteps({ stage: "room", mood: m })[1].label, `Loading the ${MOOD_SPECS[m].label} room`);
    assert.equal(bootSteps(BOOT_START)[1].label, "Loading the room");
    assert.equal(bootSteps({ stage: "share", mood: null })[0].label, "Opening the shared setup");
    assert.equal(bootSentence({ stage: "room", mood: "daylight" }), "Setting up the studio. Step 2 of 3: Loading the Daylight room.");
    assert.equal(bootSentence({ stage: "ready", mood: "noir" }), "The studio is ready.");
  });

  it("covers the studio until it is drawn, but never the entry screen", () => {
    const shown = (stage: BootStage) => loaderShown({ stage, mood: null });
    assert.deepEqual((["code", "share", "room", "set"] as const).map(shown), [true, true, true, true]);
    assert.equal(shown("entry"), false);
    assert.equal(shown("ready"), false);
  });

  it("keeps the mood once known, and never comes back after ready", () => {
    let s = nextBoot(BOOT_START, { stage: "room", mood: "daylight" });
    s = nextBoot(s, { stage: "set" });
    assert.deepEqual(s, { stage: "set", mood: "daylight" });
    assert.equal(nextBoot(s, { stage: "set" }), s, "the same report changes nothing");
    const ready = nextBoot(s, { stage: "ready" });
    // a hidden page's effects run again when it is shown: an old stage must not bring the loading screen back
    for (const stage of ["code", "share", "entry", "room", "set"] as const) assert.equal(nextBoot(ready, { stage, mood: "noir" }), ready);
  });

  it("is told each stage by the code that does it, and has no timer of its own", () => {
    const app = read("src/components/StudioApp.tsx");
    for (const at of ["share", "room", "set", "entry"]) assert.match(app, new RegExp(`<BootMark at="${at}"`), at);
    assert.match(read("src/components/StudioClient.tsx"), /<BootMark at="code" \/>/);
    const scene = read("src/components/StudioScene.tsx");
    assert.match(scene, /bootReport\(\{ stage: "ready" \}\)/);
    assert.match(scene, /<FirstFrame onDrawn=\{onFirstFrame\} \/>/);
    // the picture behind it is never one of the room: those show the flag (RULES 5)
    const loader = read("src/components/StudioBoot.tsx");
    assert.match(loader, /PICTURES\.heroBottle/);
    assert.doesNotMatch(loader, /PICTURES\.room|setInterval|setTimeout|Math\.random|Date\.now/);
    // the screen itself is shared with the editor: it draws what it is told, and its one timeout only lets go of it after the fade
    assert.match(loader, /<LoadingScreen data-studio-loader shown=\{loaderShown\(boot\)\} picture=\{PICTURES\.heroBottle\}/);
    const screen = read("src/components/LoadingScreen.tsx");
    assert.doesNotMatch(screen, /PICTURES\.|setInterval|Math\.random|Date\.now/);
    assert.equal(screen.match(/setTimeout/g)?.length, 1);
  });
});

describe("boot: desktop only (RULES 1)", () => {
  it("asks one question of the device, the same in the script and the stylesheet", () => {
    assert.equal(TOUCH_ONLY_QUERY, "(hover: none) and (pointer: coarse)");
    assert.ok(read("src/app/globals.css").includes(`@custom-variant touch-only (@media ${TOUCH_ONLY_QUERY});`));
  });

  it("starts neither the studio nor the editor on a phone, and loads none of their code for the screen it shows", () => {
    const shell = read("src/components/StudioShell.tsx");
    assert.match(shell, /if \(!started && !editorOpen && desktop\) setStarted\(true\);/);
    assert.match(shell, /<StudioClient run=\{started\} \/>/);
    assert.match(shell, /\{turnedAway \? null : children\}/);
    assert.match(read("src/components/StudioClient.tsx"), /\{run \? <StudioApp \/> : null\}/);
    for (const f of ["src/components/DesktopOnly.tsx", "src/components/StudioBoot.tsx", "src/components/LoadingScreen.tsx", "src/studio/boot.ts"]) {
      assert.doesNotMatch(read(f), /from\s+["'](?:three|@react-three\/[^"']+|\.\/StudioApp|\.\/StudioScene|@\/studio\/store)["']/, `${f} pulls in the studio`);
    }
  });
});
