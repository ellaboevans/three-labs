/**
 * The video editor's loading screen (ADR-015 "The editor's loading screen"): the studio's own screen, with
 * the editor's real stages in order, each reported by the code that does it. Run by `npm test`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { EDITOR_BOOT_START, editorBootSentence, editorBootSteps, editorLoaderShown, nextEditorBoot, type EditorBootStage } from "./boot";

const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
const states = (s: EditorBootStage) => editorBootSteps(s).map((x) => x.state).join(" ");

describe("edit boot: the loading screen's steps", () => {
  it("goes code, project, titles and sound in order, one step under way at a time", () => {
    assert.equal(states(EDITOR_BOOT_START), "now next next");
    assert.equal(states("project"), "done now next");
    assert.equal(states("recording"), "done now next");
    assert.equal(states("type"), "done done now");
    assert.equal(states("ready"), "done done done");
  });

  it("names the recording when the studio handed one over", () => {
    assert.equal(editorBootSteps("project")[1].label, "Opening your project");
    assert.equal(editorBootSteps("recording")[1].label, "Adding your recording");
    assert.equal(editorBootSentence("recording"), "Setting up the editor. Step 2 of 3: Adding your recording.");
    assert.equal(editorBootSentence("ready"), "The editor is ready.");
  });

  it("covers the editor until it is ready, and never comes back", () => {
    assert.deepEqual((["code", "project", "recording", "type"] as const).map(editorLoaderShown), [true, true, true, true]);
    assert.equal(editorLoaderShown("ready"), false);
    assert.equal(nextEditorBoot("code", "project"), "project");
    // the page's effects run again each time it is shown: an old stage must not bring the loading screen back
    for (const stage of ["code", "project", "recording", "type"] as const) assert.equal(nextEditorBoot("ready", stage), "ready");
  });

  it("is the studio's screen, told each stage by the code that does it", () => {
    const boot = read("src/components/edit/EditorBoot.tsx");
    assert.match(boot, /<LoadingScreen data-editor-loading fixed shown=\{editorLoaderShown\(boot\)\} picture=\{PICTURES\.clipPoster\}/);
    // never a picture of the room (those show the flag, RULES 5), and no clock of its own
    assert.doesNotMatch(boot, /PICTURES\.room|setInterval|setTimeout|Math\.random|Date\.now/);
    assert.match(read("src/components/edit/EditorClient.tsx"), /loading: \(\) => <EditorBootMark at="code" \/>/);
    const page = read("src/components/edit/EditorPage.tsx");
    for (const at of ["project", "recording", "type"]) assert.match(page, new RegExp(`at\\("${at}"\\);`), at);
    assert.match(page, /setReady\(true\);\s+bootReport\("ready"\);/);
    // the old line of grey text is gone from both places
    for (const f of ["src/components/edit/EditorClient.tsx", "src/components/edit/EditorPage.tsx"]) assert.doesNotMatch(read(f), /Opening the editor/, f);
  });
});
