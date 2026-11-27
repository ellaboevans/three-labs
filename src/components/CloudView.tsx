"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AdditiveBlending, DynamicDrawUsage, type BufferGeometry, type ShaderMaterial } from "three";
import { buildCloud, type Layout } from "@/dataviz/cloud";

const vertex = /* glsl */ `
attribute vec3 aFrom;
attribute vec3 aTo;
attribute vec3 aColor;
attribute float aSize;
attribute float aRand;
uniform float uMix;
uniform float uTime;
uniform float uPx;
varying vec3 vColor;

void main() {
  // Each point starts moving at a different moment, so the whole cloud
  // flows from one layout to the next instead of moving as one block.
  float local = clamp((uMix - aRand * 0.4) / 0.6, 0.0, 1.0);
  float e = local * local * (3.0 - 2.0 * local);

  vec3 p = mix(aFrom, aTo, e);
  // Bulge outward mid-flight so paths curve rather than cut straight through.
  p += normalize(p + 1e-5) * sin(e * 3.14159) * 0.6 * aRand;
  // Idle shimmer.
  p += 0.012 * vec3(sin(uTime + p.y * 3.0), sin(uTime * 1.1 + p.z * 3.0), sin(uTime * 0.9 + p.x * 3.0));

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = aSize * uPx / -mv.z;
  gl_Position = projectionMatrix * mv;
  vColor = aColor;
}
`;

const fragment = /* glsl */ `
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d);
  gl_FragColor = vec4(vColor, a * 0.3);
  #include <colorspace_fragment>
}
`;

export default function CloudView({
  layout,
  count,
  pointSize,
}: {
  layout: Layout;
  count: number;
  pointSize: number;
}) {
  const data = useMemo(() => buildCloud(count), [count]);
  // aFrom / aTo are rewritten on every layout change, so they must be copies.
  const buffers = useMemo(
    () => ({
      zeros: new Float32Array(count * 3),
      from: data.layouts[layout].slice(),
      to: data.layouts[layout].slice(),
    }),
    // Only (re)built when the dataset is; layout changes go through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data],
  );
  const uniforms = useMemo(
    () => ({ uMix: { value: 1 }, uTime: { value: 0 }, uPx: { value: 20 } }),
    [],
  );

  const geo = useRef<BufferGeometry>(null);
  const mat = useRef<ShaderMaterial>(null);
  const shown = useRef<Layout>(layout);
  const mix = useRef(1); // transition progress 0..1; written to the uniform in useFrame
  const dpr = useThree((s) => s.viewport.dpr);

  useEffect(() => {
    if (shown.current === layout) return;
    shown.current = layout;
    const g = geo.current;
    if (!g) return;
    const from = g.attributes.aFrom;
    const to = g.attributes.aTo;
    const progress = mix.current;

    // Snapshot where each point is *right now* (same easing as the shader) so
    // changing layout mid-flight doesn't make points jump.
    for (let i = 0; i < data.count; i++) {
      const local = Math.min(1, Math.max(0, (progress - data.rand[i] * 0.4) / 0.6));
      const e = local * local * (3 - 2 * local);
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k;
        from.array[j] += (to.array[j] - from.array[j]) * e;
      }
    }
    (to.array as Float32Array).set(data.layouts[layout]);
    from.needsUpdate = true;
    to.needsUpdate = true;
    mix.current = 0;
  }, [layout, data]);

  useFrame((state, dt) => {
    const u = mat.current?.uniforms;
    if (!u) return;
    u.uTime.value = state.clock.elapsedTime;
    u.uPx.value = pointSize * dpr;
    mix.current = Math.min(1, mix.current + dt / 1.8);
    u.uMix.value = mix.current;
  });

  return (
    // The shader owns positions, so three's bounding sphere (from the dummy
    // `position` attribute) is meaningless: disable frustum culling.
    <points frustumCulled={false}>
      <bufferGeometry ref={geo}>
        <bufferAttribute attach="attributes-position" args={[buffers.zeros, 3]} />
        <bufferAttribute attach="attributes-aFrom" args={[buffers.from, 3]} usage={DynamicDrawUsage} />
        <bufferAttribute attach="attributes-aTo" args={[buffers.to, 3]} usage={DynamicDrawUsage} />
        <bufferAttribute attach="attributes-aColor" args={[data.color, 3]} />
        <bufferAttribute attach="attributes-aSize" args={[data.size, 1]} />
        <bufferAttribute attach="attributes-aRand" args={[data.rand, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        vertexShader={vertex}
        fragmentShader={fragment}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
}
