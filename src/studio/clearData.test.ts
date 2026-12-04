/** Which browser keys "Clear data on this device" may remove: the studio's own, never another site's or a lookalike. Run by `npm test`. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { isOwnKey, OWN_PREFIXES } from "./clearData";
import { PLAY_KEY } from "./play/progress";
import { BEFORE_SHARE_KEY, PICK_MOOD_KEY, REJECTED_KEY, STORAGE_KEY } from "./store";
import { PROJECT_STORAGE_KEY } from "./edit/library";

test("every key the studio writes is covered", () => {
  for (const k of [STORAGE_KEY, REJECTED_KEY, PICK_MOOD_KEY, BEFORE_SHARE_KEY, PLAY_KEY, PROJECT_STORAGE_KEY, "three-lab.studio.prefs.v1", "three-lab.studio.edit-layout.v1", "studio.hint.camera"]) {
    assert.equal(isOwnKey(k), true, k);
  }
});

test("keys that are not the studio's are left alone", () => {
  for (const k of ["theme", "three-lab", "other.three-lab.studio.x", "my-studio.hint.a", "studio-edit-v2", ""]) assert.equal(isOwnKey(k), false, k);
  assert.ok(OWN_PREFIXES.length >= 3);
});
