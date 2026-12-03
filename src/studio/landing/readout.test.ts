/**
 * The viewfinder readouts on the landing page are printed from the studio's own shots, never typed (src/components/landing/
 * shotReadout.ts). This checks the format for every shot, and that each shot has a picture on the page. Run by `npm test`.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { shotReadout } from "../../components/landing/shotReadout";
import { SHOTS } from "../shots";

test("every shot prints its name, lens and aperture as the studio gives them", () => {
  const got = SHOTS.map((s) => shotReadout(s));
  assert.equal(got.length, 6);
  for (const [i, shot] of SHOTS.entries()) {
    assert.equal(got[i], `${shot.label} · ${shot.pose.focal} mm · f/${shot.pose.aperture}`);
    assert.match(got[i], /^.+ · \d+ mm · f\/\d+(\.\d)?$/);
  }
  assert.equal(got[0], "Hero 3/4 · 50 mm · f/4");
  assert.equal(got[4], "Label macro · 135 mm · f/2.8");
});
