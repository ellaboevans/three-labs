/**
 * Every dialog comes and goes with the same motion (2026-12-01; `components/ui/presence.tsx`,
 * `app/globals.css`). Run with `npm test`. These read the source as text: the components are TSX
 * and the motion is CSS, neither of which the test build compiles.
 *
 * They hold in place: each dialog's backdrop and panel carry the motion's classes; every place
 * that shows one does it inside `Presence`, so it can animate out; the lengths in the CSS and in
 * `Presence` agree; and reduced motion, from the system or the studio's own switch, stills it.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (...p: string[]) => readFileSync(path.join(root, ...p), "utf8");

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) out.push(...sources(p));
    else if (/\.tsx$/.test(f)) out.push(p);
  }
  return out;
}

const css = read("src", "app", "globals.css");
const presence = read("src", "components", "ui", "presence.tsx");
/** Seconds, from a rule like `.dialog-panel { animation: dialog-panel-in 0.34s … }`. */
const seconds = (rule: string, name: string) => {
  const m = css.match(new RegExp(`${rule.replace(/[.[\]"=]/g, (c) => `\\${c}`)}\\s*\\{[^}]*animation:\\s*${name}\\s+([\\d.]+)s`));
  assert.ok(m, `${rule} runs ${name}`);
  return Number(m[1]);
};
const constant = (name: string) => Number(presence.match(new RegExp(`export const ${name} = (\\d+);`))![1]);

describe("dialog motion", () => {
  it("every dialog's backdrop and panel carry the motion's classes", () => {
    // the modal dialogs (the editor's popovers are not modal: they have a motion of their own, below)
    const dialogs = sources(path.join(root, "src")).filter((f) => /role="dialog"/.test(readFileSync(f, "utf8")) && /aria-modal="true"/.test(readFileSync(f, "utf8")));
    assert.ok(dialogs.length >= 4, `found ${dialogs.length}`);
    for (const f of dialogs) {
      const text = readFileSync(f, "utf8");
      assert.match(text, /dialog-backdrop/, `${path.relative(root, f)}: no dialog-backdrop`);
      assert.match(text, /dialog-panel/, `${path.relative(root, f)}: no dialog-panel`);
    }
  });

  it("the editor's popovers, menus and tooltips (shadcn/ui) come in softly, and are still with reduced motion", () => {
    // they are shadcn/ui's, which animate in and out by state
    for (const f of ["popover", "dropdown-menu", "context-menu", "dialog", "tooltip", "select"]) {
      assert.match(read("src", "components", "ui", `${f}.tsx`), /data-open:animate-in/, f);
    }
    // they are put in the editor's floating layer, which stills every animation under the system's setting
    const page = read("src", "components", "edit", "EditorPage.tsx");
    assert.match(page, /<div ref=\{setLayer\} className="[^"]*motion-reduce:\*\*:animate-none!/);
    // and what the editor fades in by itself is still too
    assert.match(read("src", "components", "edit", "ui.tsx"), /export const fadeIn = "animate-in fade-in-0 duration-200 motion-reduce:animate-none";/);
  });

  it("every place that shows a dialog does it inside Presence, so it can animate out", () => {
    const scene = read("src", "components", "StudioScene.tsx");
    for (const tag of ["<BriefPicker", "<ReviewDialog", "<RenderDialog", "<JournalDialog", "<PictureEditor", "<GalleryCard"]) {
      const at = scene.indexOf(tag);
      assert.ok(at > 0, tag);
      const before = scene.slice(0, at);
      assert.ok(before.lastIndexOf("<Presence>") > before.lastIndexOf("</Presence>"), `${tag} is not inside <Presence>`);
    }
    const note = read("src", "components", "PrivacyNote.tsx");
    assert.ok(note.indexOf("<Presence>") < note.indexOf('role="dialog"') && note.indexOf('role="dialog"') < note.indexOf("</Presence>"), "Privacy and credits");
  });

  it("dialogs that listen for keys stand down while closing", () => {
    for (const f of ["src/components/play/PlayUI.tsx", "src/components/GalleryCard.tsx", "src/studio/products/picture/PictureEditor.tsx"]) {
      assert.match(read(f), /usePresenceClosing\(\)/, f);
    }
  });

  it("the lengths in the CSS and in Presence agree, and closing is quicker than opening", () => {
    const enter = seconds(".dialog-panel", "dialog-panel-in");
    const exit = seconds('[data-presence="closed"] .dialog-panel', "dialog-panel-out");
    assert.equal(Math.round(enter * 1000), constant("DIALOG_ENTER_MS"));
    assert.equal(Math.round(exit * 1000), constant("DIALOG_EXIT_MS"));
    assert.ok(exit < enter);
    assert.ok(enter >= 0.2 && enter <= 0.45, "soft, not slow");
    assert.ok(seconds('[data-presence="closed"] .dialog-backdrop', "dialog-backdrop-out") <= exit, "the backdrop is gone by the time Presence lets go");
  });

  it("reduced motion stills it, from the system or from the studio's own switch", () => {
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.dialog-panel[^}]*animation: none/);
    assert.match(css, /\[data-reduce-motion="on"\] \.dialog-panel[^}]*animation: none/);
    assert.match(read("src", "components", "StudioScene.tsx"), /data-reduce-motion=\{reduceMotion \? "on" : undefined\}/);
    // with no animation Presence lets go at once
    assert.match(presence, /animated \? DIALOG_EXIT_MS \+ 80 : 0/);
  });
});
