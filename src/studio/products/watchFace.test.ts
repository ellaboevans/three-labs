/**
 * The watch's printed dial (PHASES "Phase 9", PRD-005): which numerals are printed and where, that
 * the maker's mark, name and the coat of arms fit on the dial without touching each other or the
 * numerals, that the arms are drawn only for the dial, and that the watch's new defaults are valid.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ARMS_H, ARMS_URL, ARMS_W, COAT_ASPECT } from "./arms";
import { DEFAULT_WATCH, WATCH_DIALS } from "./catalog";
import { ARMS_AT, armsBottom, BRAND_AT, DIAL_R, NUMERAL_R, NUMERALS, numeralAt, numeralTurn } from "./watchFace";
import { WATCH_BRAND } from "./credit";

describe("the watch's dial", () => {
  it("prints 12, 1, 2, 3, 4, 8, 9, 10 and 11, and leaves 5, 6 and 7 for the coat of arms", () => {
    assert.deepEqual(NUMERALS.map((n) => n.n).sort((a, b) => a - b), [1, 2, 3, 4, 8, 9, 10, 11, 12]);
  });
  it("sets 12, 3 and 9 larger than the rest, and upright; the others are turned so their tops point out", () => {
    for (const { n, capH, upright } of NUMERALS) {
      assert.equal(capH, n % 3 === 0 ? 2.8 : 1.9, String(n));
      assert.equal(upright, n % 3 === 0, String(n));
      assert.equal(numeralTurn(n), n % 3 === 0 ? 0 : (n % 12) * 30, String(n));
    }
  });
  it("puts the numerals on a circle inside the dial, 12 at the top and 3 at the right", () => {
    const [x12, y12] = numeralAt(12), [x3, y3] = numeralAt(3), [x9] = numeralAt(9);
    assert.ok(Math.abs(x12) < 1e-9 && Math.abs(y12 - NUMERAL_R) < 1e-9);
    assert.ok(Math.abs(x3 - NUMERAL_R) < 1e-9 && Math.abs(y3) < 1e-9);
    assert.ok(x9 < 0);
    assert.ok(NUMERAL_R + 2.8 / 2 < DIAL_R, "the largest numeral stays on the dial");
  });
  it("sizes the mark, name and place as the photograph shows: the name is the biggest, the place the smallest", () => {
    assert.ok(BRAND_AT.nameCap > BRAND_AT.placeCap * 1.8);
    assert.ok(BRAND_AT.nameWidth > BRAND_AT.placeWidth * 1.7);
    assert.ok(BRAND_AT.markSize > 2 && BRAND_AT.markSize < 2.6);
  });
  it("keeps the mark, the name and the place clear of the 12 above and the arms below, in order down the dial", () => {
    const [, y12] = numeralAt(12);
    const markTop = BRAND_AT.mark[1] + BRAND_AT.markSize * 0.6; // the shield is about 0.6 of its width either side of centre
    assert.ok(markTop < y12 - 2.8 / 2, `mark top ${markTop.toFixed(2)} vs 12's foot ${(y12 - 1.4).toFixed(2)}`);
    assert.ok(BRAND_AT.name[1] < BRAND_AT.mark[1] - BRAND_AT.markSize * 0.4);
    assert.ok(BRAND_AT.place[1] + BRAND_AT.placeCap / 2 < BRAND_AT.name[1] - BRAND_AT.nameCap / 2);
    assert.ok(BRAND_AT.place[1] - BRAND_AT.placeCap / 2 > 0.5, "the place stays above the hands' hub");
    assert.ok(ARMS_AT.top < -1, "the arms hang below the middle of the dial");
  });
  it("keeps the whole coat of arms on the dial, upright and in proportion", () => {
    const half = ARMS_AT.width / 2, bottom = armsBottom();
    assert.ok(Math.hypot(half, bottom) < DIAL_R - 0.5, `lower corner at ${Math.hypot(half, bottom).toFixed(2)} of ${DIAL_R}`);
    assert.ok(Math.hypot(half, ARMS_AT.top) < DIAL_R);
    assert.ok(Math.abs(bottom - (ARMS_AT.top - ARMS_AT.width * COAT_ASPECT)) < 1e-9, "never stretched: its height follows its width");
    assert.equal(COAT_ASPECT, ARMS_H / ARMS_W);
  });
  it("uses the whole unmodified drawing, with its credit written down", () => {
    const file = path.join(process.cwd(), "public", ARMS_URL.replace(/^\//, ""));
    const svg = readFileSync(file, "utf8");
    assert.match(svg, /<svg width="720" height="600"/);
    assert.ok(svg.includes("#fcd116") && svg.includes("#006b3f") && svg.includes("#ce1126"), "the drawing's own colours are there");
    const assets = readFileSync(path.join(process.cwd(), "ASSETS.md"), "utf8");
    assert.match(assets, /Sodacan/);
    assert.match(assets, /CC BY-SA 3\.0/);
    assert.match(assets, /coat-of-arms-of-ghana\.svg/);
  });
  it("has the maker's name and place as the brand file says", () => {
    assert.equal(WATCH_BRAND.name, "CAVEMAN");
    assert.equal(WATCH_BRAND.place, "ACCRA");
  });
  it("starts as a gold watch with a black dial, and offers black, blue and red dials as well", () => {
    assert.equal(DEFAULT_WATCH.metal, "gold");
    assert.equal(DEFAULT_WATCH.dial, "#111214");
    const names = WATCH_DIALS.map((d) => d.name);
    for (const n of ["Black", "Blue", "Red"]) assert.ok(names.includes(n), n);
  });
  it("reads the coat of arms file in one place only, and draws it only on the dial", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = path.join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(f) && !/\.test\.ts$/.test(f) && /coat-of-arms-of-ghana|ARMS_URL|loadArms/.test(readFileSync(p, "utf8"))) hits.push(path.relative(process.cwd(), p));
      }
    };
    walk(path.join(process.cwd(), "src"));
    const sorted = hits.sort();
    // arms.ts reads the file; the watch and the Render's session ask for it to be loaded; the dial draws what they pass it
    assert.deepEqual(sorted, [
      path.join("src", "studio", "products", "Watch.tsx"),
      path.join("src", "studio", "products", "arms.ts"),
      path.join("src", "studio", "render", "session.ts"),
    ]);
  });
});
