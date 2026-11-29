/** Depth of field's background blur size (ADR-009 "Performance pass"). Guards the one library internal `dof.ts` relies on. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DepthOfFieldEffect } from "postprocessing";
import { PerspectiveCamera } from "three";
import { setBackgroundBlurSmall } from "./dof";
import { TIERS } from "./quality";

type Sized = { width: number; height: number };
const parts = (e: DepthOfFieldEffect) => e as unknown as { renderTargetFar: Sized; renderTargetMasked: Sized; renderTargetCoC: Sized; renderTargetNear: Sized };

describe("depth of field's background blur", () => {
  it("is full size as the library builds it, and half size when asked, with the mask and focus map left alone", () => {
    const e = new DepthOfFieldEffect(new PerspectiveCamera());
    e.setSize(1920, 1200);
    assert.equal(parts(e).renderTargetFar.width, 1920, "the library draws it at the picture's size");
    assert.equal(parts(e).renderTargetNear.width, 960, "and the foreground's at half");
    assert.equal(setBackgroundBlurSmall(e, true), true, "the buffer this relies on exists in this version of the library");
    assert.deepEqual([parts(e).renderTargetFar.width, parts(e).renderTargetFar.height], [960, 600]);
    assert.deepEqual([parts(e).renderTargetMasked.width, parts(e).renderTargetCoC.width], [1920, 1920], "what keeps in-focus edges sharp stays full size");
  });

  it("stays small through a resize, and goes back when switched off", () => {
    const e = new DepthOfFieldEffect(new PerspectiveCamera());
    e.setSize(1920, 1200);
    setBackgroundBlurSmall(e, true);
    e.setSize(1280, 800);
    assert.deepEqual([parts(e).renderTargetFar.width, parts(e).renderTargetFar.height], [640, 400]);
    setBackgroundBlurSmall(e, true);
    assert.equal(parts(e).renderTargetFar.width, 640, "asking twice changes nothing");
    setBackgroundBlurSmall(e, false);
    assert.deepEqual([parts(e).renderTargetFar.width, parts(e).renderTargetFar.height], [1280, 800]);
    e.setSize(2560, 1600);
    assert.equal(parts(e).renderTargetFar.width, 2560);
  });

  it("is small on Low and Medium only: High and Cinema look as they did", () => {
    assert.deepEqual([TIERS.low.camera.dofBackground, TIERS.medium.camera.dofBackground, TIERS.high.camera.dofBackground, TIERS.cinema.camera.dofBackground], ["half", "half", "full", "full"]);
  });
});
