"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MeshReflectorMaterial } from "@react-three/drei";
import type { Group } from "three";
import { Plastic } from "./materialsLib";
import { TURNTABLE_RADIUS, TURNTABLE_TOP, type SubjectState } from "./products/catalog";
import { ProductView } from "./products/ProductView";
import { videoHold } from "./video/hold";

/** The product on a mirror-like acrylic turntable. Every product stands on it the same way. */
export function Subject({
  subject, spin, mirror, mirrorSize = 512, transmission = true,
}: { subject: SubjectState; spin: boolean; mirror: boolean; mirrorSize?: number; transmission?: boolean }) {
  const turntable = useRef<Group>(null);
  // where the turntable was when a video recording took it over, to put it back afterwards
  const restAngle = useRef<number | null>(null);
  // spinning asks for its own next frame, so when it is switched back on (after the Render dialog
  // or the video editor rested it) something has to ask for the first one (RULES 23)
  const invalidate = useThree((st) => st.invalidate);
  useEffect(() => {
    if (spin) invalidate();
  }, [spin, invalidate]);
  useFrame((state, dt) => {
    const t = turntable.current;
    if (!t) return;
    // a video recording sets the angle frame by frame (ADR-014 §1), from where it was
    if (videoHold.active) {
      if (restAngle.current === null) restAngle.current = t.rotation.y;
      t.rotation.y = restAngle.current + videoHold.turn;
      return;
    }
    if (restAngle.current !== null) {
      t.rotation.y = restAngle.current;
      restAngle.current = null;
    }
    videoHold.live = t.rotation.y;
    if (!spin) return;
    // dt is clamped: after an idle spell (on-demand rendering) the first delta can be seconds long.
    t.rotation.y += Math.min(dt, 0.1) * 0.5;
    videoHold.live = t.rotation.y;
    // The canvas renders on demand; a spinning turntable needs the next frame.
    state.invalidate();
  });
  const R = TURNTABLE_RADIUS;
  return (
    <group>
      {/* acrylic disc: glossy sides, mirror top that reflects the product */}
      <mesh position={[0, TURNTABLE_TOP / 2, 0]} castShadow>
        <cylinderGeometry args={[R, R, TURNTABLE_TOP, 96]} />
        <Plastic kind="acrylic" />
      </mesh>
      <mesh position={[0, TURNTABLE_TOP + 0.0005, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[R, 96]} />
        {mirror ? (
          // A planar reflection re-renders the whole scene, so it's the most expensive thing here.
          <MeshReflectorMaterial
            key={mirrorSize}
            resolution={mirrorSize}
            blur={[260, 80]}
            mixBlur={0.6}
            mixStrength={4}
            mirror={1}
            depthScale={0.3}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.2}
            color="#0a0a0c"
            metalness={0}
            roughness={0.5}
          />
        ) : (
          <Plastic kind="acrylic" />
        )}
      </mesh>
      {/* named so dev tools (the picture test-set capture) can find the product */}
      <group ref={turntable} name="turntable" position={[0, TURNTABLE_TOP, 0]}>
        <ProductView subject={subject} transmission={transmission} />
      </group>
    </group>
  );
}
