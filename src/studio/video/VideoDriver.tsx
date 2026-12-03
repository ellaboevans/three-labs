"use client";

/**
 * Inside the canvas: what a video recording needs from the live renderer (ADR-014 §1, §6). It owns
 * nothing of the encoder (that is `recorder.ts`, loaded when Record is pressed): it puts the
 * canvas into recording, draws one exact frame at a time, and puts everything back.
 *
 * - **The frame loop is R3F's `never`** while recording, and each frame is drawn with
 *   `advance(t, false)`: every `useFrame` sees the same fixed step, and the global hooks (Auto
 *   quality's GPU timer, the photographer's idle mark) do not run.
 * - **The drawing buffer is the video's size** at pixel ratio 1; the effects composer follows it.
 * - **The camera draws only the viewfinder's part of its view** (`setViewOffset`), so the video is
 *   framed as a still of the same shot is.
 * - **The grain starts from 0** each time (the effects' time), so the same setup records the same video.
 */
import { useEffect, type RefObject } from "react";
import { advance, useThree } from "@react-three/fiber";
import type { PerspectiveCamera } from "three";
import type { EffectComposer } from "postprocessing";
import { qualityRuntime } from "../qualityRuntime";
import { videoHold } from "./hold";
import { poseToPos, type CamPose } from "../shots";
import { viewOffset, type Viewfinder } from "./plan";

export interface VideoDriver {
  /** Hold the Cinema tier's effects for the recording (they are rebuilt before the first frame is drawn). */
  prepare(): void;
  /** Take the canvas over at the video's size, framed as `viewfinder` is. Returns the canvas the frames are drawn into. */
  begin(o: { width: number; height: number; viewfinder: Viewfinder }): HTMLCanvasElement;
  /** Draw one frame at time `t` (seconds from the start), with the turntable turned `turn` radians from where it was. */
  draw(t: number, turn: number): void;
  /** Put everything back as it was, the quality hold too. Returns how many frames were drawn. Safe to call twice. */
  end(): number;
  /** Whether the WebGL context has been lost (a recording that asked too much of the GPU). */
  lost(): boolean;
  /**
   * Whether the shooting camera is where this pose puts it, with its lens. A camera move sets the
   * pose through React, and the canvas's own React commits a moment later: a frame is drawn only
   * once this says the camera is there.
   */
  cameraAt(pose: CamPose): boolean;
}

interface Saved {
  dpr: number;
  width: number;
  height: number;
  frames: number;
  camera: PerspectiveCamera;
}

export function VideoDriverBridge({ driverRef, composerRef }: { driverRef: RefObject<VideoDriver | null>; composerRef: RefObject<EffectComposer | null> }) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    let saved: Saved | null = null;
    let size = { width: 0, height: 0 };
    let drawn = 0;
    driverRef.current = {
      prepare() {
        qualityRuntime.hold("cinema", get().gl);
      },
      begin({ width, height, viewfinder }) {
        const st = get();
        const camera = st.camera as PerspectiveCamera;
        saved = { dpr: st.gl.getPixelRatio(), width: st.size.width, height: st.size.height, frames: 0, camera };
        size = { width, height };
        drawn = 0;
        videoHold.turn = 0;
        videoHold.active = true;
        // from here, frames are drawn only by draw(), at the times it is given
        st.setFrameloop("never");
        st.gl.setPixelRatio(1);
        st.gl.setSize(width, height, false);
        camera.setViewOffset(...viewOffset(viewfinder));
        camera.updateProjectionMatrix();
        // the grain (and anything else the effects animate) starts from 0
        for (const pass of composerRef.current?.passes ?? []) {
          const m = (pass as unknown as { fullscreenMaterial?: { time?: number } }).fullscreenMaterial;
          if (m && typeof m.time === "number") m.time = 0;
        }
        return st.gl.domElement;
      },
      draw(t, turn) {
        const st = get();
        // something resized the renderer meanwhile (the window): put the video's size back first
        if (st.gl.domElement.width !== size.width || st.gl.domElement.height !== size.height || st.gl.getPixelRatio() !== 1) {
          st.gl.setPixelRatio(1);
          st.gl.setSize(size.width, size.height, false);
        }
        videoHold.turn = turn;
        advance(t, false, st);
        drawn++;
      },
      end() {
        const st = get();
        qualityRuntime.hold(null, st.gl);
        if (!saved) return drawn;
        videoHold.active = false;
        videoHold.turn = 0;
        saved.camera.clearViewOffset();
        saved.camera.updateProjectionMatrix();
        st.gl.setPixelRatio(saved.dpr);
        st.gl.setSize(saved.width, saved.height, true);
        st.setFrameloop("demand");
        saved = null;
        // the resize cleared the canvas, and the turntable and contact shadow go back on the next frames (RULES 23)
        st.invalidate(3);
        return drawn;
      },
      lost: () => get().gl.getContext().isContextLost(),
      cameraAt(pose) {
        const camera = get().camera as PerspectiveCamera;
        const [x, y, z] = poseToPos(pose);
        const fov = (2 * Math.atan(12 / pose.focal) * 180) / Math.PI;
        return Math.abs(camera.position.x - x) < 1e-6 && Math.abs(camera.position.y - y) < 1e-6 && Math.abs(camera.position.z - z) < 1e-6 && Math.abs(camera.fov - fov) < 1e-6;
      },
    };
    return () => {
      driverRef.current?.end();
      driverRef.current = null;
    };
  }, [get, driverRef, composerRef]);
  return null;
}
