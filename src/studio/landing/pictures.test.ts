/**
 * The landing page's picture list (src/components/landing/pictures.ts) agrees with what the capture script made
 * (public/landing/captures.json), every file exists with the recorded bytes, and nothing on the page's source
 * names the watch's maker outside its one allowed file. Run by `npm test`.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { PICTURES } from "../../components/landing/pictures";

const ROOT = process.cwd(); // `npm test` runs from the repository root, as in the other tests that read files
const manifest = JSON.parse(readFileSync(path.join(ROOT, "public/landing/captures.json"), "utf8")) as { files: { file: string; width: number; height: number; bytes: number; sha256: string }[] };

test("every picture the page lists is in the manifest, at the size it says, with the recorded bytes and hash", () => {
  for (const [key, p] of Object.entries(PICTURES)) {
    const m = manifest.files.find((f) => f.file === p.file);
    assert.ok(m, `${key}: ${p.file} is not in captures.json`);
    assert.equal(p.width, m.width, `${key}: width`);
    assert.equal(p.height, m.height, `${key}: height`);
    const file = path.join(ROOT, "public/landing", p.file);
    assert.equal(statSync(file).size, m.bytes, `${key}: bytes on disk`);
    assert.equal(createHash("sha256").update(readFileSync(file)).digest("hex"), m.sha256, `${key}: sha256`);
    assert.ok(p.alt.length > 20, `${key}: alt text says what is shown`);
  }
});

test("the landing components do not name the watch's maker (only products/credit.ts may)", () => {
  const dir = path.join(ROOT, "src/components/landing");
  for (const f of readdirSync(dir)) {
    const src = readFileSync(path.join(dir, f), "utf8");
    assert.ok(!/caveman/i.test(src), `${f} names the maker`);
  }
});
