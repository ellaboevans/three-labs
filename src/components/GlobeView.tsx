"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type ElementRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  Color,
  DoubleSide,
  Matrix4,
  Object3D,
  Quaternion,
  Vector3,
  type InstancedMesh,
  type Mesh,
  type Points,
} from "three";
import { CITIES, LINKS } from "@/dataviz/cities";
import { countryBorders, GLOBE_R, landDots, latLonToVec3, type CountryLabel } from "@/dataviz/geo";

const UP = new Vector3(0, 1, 0);
const FWD = new Vector3(0, 0, 1);
const PULSES_PER_ARC = 2;

const cityDir = CITIES.map((c) => new Vector3(...latLonToVec3(c.lat, c.lon, 1)));

const barHeight = (value: number) => 0.08 + (value / 100) * 0.75;

/** Points along a great-circle arc, lifted off the surface by an amount that grows with distance. */
function arcPoints(a: number, b: number, segments = 48): Float32Array {
  const va = cityDir[a];
  const vb = cityDir[b];
  const omega = Math.acos(Math.min(1, Math.max(-1, va.dot(vb))));
  const height = 0.06 + (omega / Math.PI) * 0.7;
  const out = new Float32Array((segments + 1) * 3);
  const p = new Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const s = Math.sin(omega) || 1;
    p.copy(va).multiplyScalar(Math.sin((1 - t) * omega) / s).addScaledVector(vb, Math.sin(t * omega) / s);
    p.normalize().multiplyScalar(GLOBE_R + Math.sin(Math.PI * t) * height);
    out.set([p.x, p.y, p.z], i * 3);
  }
  return out;
}

/** Flatten a list of polylines into LineSegments vertex pairs. */
function toSegments(arcs: Float32Array[]): Float32Array {
  const pts = arcs.reduce((n, a) => n + (a.length / 3 - 1) * 2, 0);
  const out = new Float32Array(pts * 3);
  let o = 0;
  for (const a of arcs) {
    for (let i = 0; i < a.length / 3 - 1; i++) {
      out.set(a.subarray(i * 3, i * 3 + 3), o);
      out.set(a.subarray(i * 3 + 3, i * 3 + 6), o + 3);
      o += 6;
    }
  }
  return out;
}

const FONT = "/fonts/Geist-Regular.ttf";

/**
 * Dot + label lying flat on the surface (tangent to the sphere, north up), like
 * the labels on a printed globe. A camera-facing billboard would be clipped by
 * the globe near the limb, because the surface rises toward the camera on the
 * centre-facing side of the label. The sphere always falls away from a tangent
 * plane, so a flat label can't intersect it. The label fades as it turns
 * edge-on, which also hides countries on the far side.
 *
 * Level of detail: with ~240 countries, only the biggest are labelled when
 * zoomed out; more appear as the camera approaches. A focused (searched)
 * country is always shown.
 *
 * Rendered in the canvas (not as DOM): drei's <Html> mounts a React root per
 * label and threw on unmount when switching views.
 */
function CountryMarker({
  country,
  pos,
  focused,
}: {
  country: CountryLabel;
  pos: [number, number, number];
  focused: boolean;
}) {
  const text = useRef<ElementRef<typeof Text>>(null);
  const dot = useRef<Mesh>(null);
  const view = useRef(new Vector3());

  const { normal, quaternion } = useMemo(() => {
    const n = new Vector3(...pos).normalize();
    // Tangent "north": world up with the normal component removed.
    const north = new Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize();
    const east = new Vector3().crossVectors(north, n); // x = y × z
    const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(east, north, n));
    return { normal: n, quaternion: q };
  }, [pos]);

  useFrame(({ camera }) => {
    const dist = camera.position.length();
    view.current.copy(camera.position).normalize();
    const facing = normal.dot(view.current);
    const edge = Math.min(1, Math.max(0, (facing - 0.3) / 0.35));

    // How many of the biggest countries are labelled at this distance.
    const budget = 40 + Math.max(0, 7 - dist) * 70;
    const lod = focused ? 1 : Math.min(1, Math.max(0, budget - country.rank));

    const a = Math.min(edge, lod);
    if (text.current) {
      text.current.fillOpacity = a * (focused ? 1 : 0.9);
      text.current.outlineOpacity = a;
      text.current.visible = a > 0.01;
    }
    if (dot.current) dot.current.visible = facing > 0.02 && lod > 0.01;
  });

  const scale = focused ? 1.5 : 1;
  return (
    <group position={pos} quaternion={quaternion}>
      <mesh ref={dot} scale={scale}>
        {/* dot scales with the label so tiny countries don't get a giant marker */}
        <sphereGeometry args={[country.size * 0.28, 10, 10]} />
        <meshBasicMaterial color={focused ? "#ffd166" : "#ffffff"} />
      </mesh>
      <Text
        ref={text}
        font={FONT}
        position={[0, 0.03 * scale, 0.012]}
        fontSize={country.size * scale}
        letterSpacing={0.08}
        anchorX="center"
        anchorY="bottom"
        color={focused ? "#ffd166" : "#e8efff"}
        outlineWidth={0.006 * scale}
        outlineColor="#04060d"
      >
        {country.name.toUpperCase()}
      </Text>
    </group>
  );
}

export interface GlobeFocus {
  name: string;
  lat: number;
  lon: number;
  seq: number;
}

/** Flies the camera to face a country, zooming in far enough that its label shows. */
function FlyTo({ focus }: { focus: GlobeFocus | null }) {
  const camera = useThree((s) => s.camera);
  const anim = useRef<{ t: number; from: Vector3; to: Vector3; d0: number; d1: number } | null>(null);
  const tmp = useRef(new Vector3());

  useEffect(() => {
    if (!focus) return;
    const d0 = camera.position.length();
    anim.current = {
      t: 0,
      from: camera.position.clone().normalize(),
      to: new Vector3(...latLonToVec3(focus.lat, focus.lon, 1)),
      d0,
      d1: Math.min(d0, 4.2),
    };
  }, [focus, camera]);

  useFrame(({ camera: cam }, dt) => {
    const a = anim.current;
    if (!a) return;
    a.t = Math.min(1, a.t + dt / 1.2);
    const e = a.t * a.t * (3 - 2 * a.t);
    tmp.current.copy(a.from).lerp(a.to, e);
    if (tmp.current.lengthSq() < 1e-6) tmp.current.copy(a.to); // antipodal guard
    tmp.current.normalize().multiplyScalar(a.d0 + (a.d1 - a.d0) * e);
    cam.position.copy(tmp.current);
    if (a.t >= 1) anim.current = null;
  });

  return null;
}

const atmoVertex = /* glsl */ `
varying vec3 vNormal;
void main() {
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const atmoFragment = /* glsl */ `
varying vec3 vNormal;
void main() {
  float i = pow(max(0.0, 0.72 - dot(vNormal, vec3(0.0, 0.0, 1.0))), 3.0);
  gl_FragColor = vec4(0.32, 0.55, 1.0, 1.0) * i * 1.6;
  #include <colorspace_fragment>
}
`;

export default function GlobeView({
  selected,
  hover,
  onHover,
  onSelect,
  pulses,
  borders,
  labels,
  countries,
  focus,
}: {
  selected: number | null;
  hover: number | null;
  onHover: (i: number | null) => void;
  onSelect: (i: number | null) => void;
  pulses: boolean;
  borders: boolean;
  labels: boolean;
  countries: (CountryLabel & { pos: [number, number, number] })[];
  focus: GlobeFocus | null;
}) {
  const dots = useMemo(() => landDots(), []);
  const borderPos = useMemo(() => countryBorders(), []);

  const arcs = useMemo(() => LINKS.map((l) => arcPoints(l.a, l.b)), []);
  const allSegments = useMemo(() => toSegments(arcs), [arcs]);
  const hotSegments = useMemo(() => {
    if (selected === null) return null;
    const mine = arcs.filter((_, i) => LINKS[i].a === selected || LINKS[i].b === selected);
    return mine.length ? toSegments(mine) : null;
  }, [arcs, selected]);

  const barGeo = useMemo(() => {
    const g = new BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0); // pivot at the base so scale.y grows outward
    return g;
  }, []);

  const dotMesh = useRef<InstancedMesh>(null);
  const bars = useRef<InstancedMesh>(null);
  const pulsePts = useRef<Points>(null);

  // Land dots: tiny discs lying on the surface.
  useLayoutEffect(() => {
    const mesh = dotMesh.current;
    if (!mesh) return;
    const o = new Object3D();
    const n = new Vector3();
    for (let i = 0; i < dots.length / 3; i++) {
      n.set(dots[i * 3], dots[i * 3 + 1], dots[i * 3 + 2]);
      o.position.copy(n).multiplyScalar(1.002);
      o.quaternion.setFromUnitVectors(FWD, n.normalize());
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [dots]);

  // Bars: position + height + colour, redone when hover/selection changes.
  useLayoutEffect(() => {
    const mesh = bars.current;
    if (!mesh) return;
    const o = new Object3D();
    const q = new Quaternion();
    // Three-stop ramp (blue -> magenta -> amber): a straight blue-to-amber
    // blend passes through a muddy grey-lilac.
    const lo = new Color("#3f6bff");
    const mid = new Color("#e8479a");
    const hi = new Color("#ffc247");
    const c = new Color();
    CITIES.forEach((city, i) => {
      const active = i === selected || i === hover;
      const w = active ? 0.075 : 0.05;
      o.position.copy(cityDir[i]).multiplyScalar(GLOBE_R);
      o.quaternion.copy(q.setFromUnitVectors(UP, cityDir[i]));
      o.scale.set(w, barHeight(city.value), w);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      const v = city.value / 100;
      if (v < 0.5) c.copy(lo).lerp(mid, v * 2);
      else c.copy(mid).lerp(hi, (v - 0.5) * 2);
      if (active) c.lerp(new Color("#ffffff"), 0.55);
      else if (selected !== null) {
        const linked = LINKS.some((l) => (l.a === selected && l.b === i) || (l.b === selected && l.a === i));
        if (!linked) c.multiplyScalar(0.35);
      }
      mesh.setColorAt(i, c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [selected, hover]);

  useEffect(() => {
    document.body.style.cursor = hover !== null ? "pointer" : "";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hover]);

  // Pulses travel along arcs. Arcs outside the selection are parked at the
  // centre of the globe, where the opaque core hides them.
  const pulsePos = useMemo(() => new Float32Array(LINKS.length * PULSES_PER_ARC * 3), []);
  useFrame((state) => {
    const pts = pulsePts.current;
    if (!pts) return;
    const attr = pts.geometry.attributes.position;
    const arr = attr.array as Float32Array;
    const t0 = state.clock.elapsedTime * 0.22;
    LINKS.forEach((l, i) => {
      const on = pulses && (selected === null || l.a === selected || l.b === selected);
      const pts3 = arcs[i];
      const seg = pts3.length / 3 - 1;
      for (let k = 0; k < PULSES_PER_ARC; k++) {
        const o = (i * PULSES_PER_ARC + k) * 3;
        if (!on) {
          arr[o] = arr[o + 1] = arr[o + 2] = 0;
          continue;
        }
        const t = (t0 * (0.6 + l.weight) + k / PULSES_PER_ARC + i * 0.137) % 1;
        const f = t * seg;
        const a = Math.floor(f);
        const m = f - a;
        const A = a * 3;
        const B = Math.min(a + 1, seg) * 3;
        arr[o] = pts3[A] + (pts3[B] - pts3[A]) * m;
        arr[o + 1] = pts3[A + 1] + (pts3[B + 1] - pts3[A + 1]) * m;
        arr[o + 2] = pts3[A + 2] + (pts3[B + 2] - pts3[A + 2]) * m;
      }
    });
    attr.needsUpdate = true;
  });

  const move = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.instanceId !== undefined) onHover(e.instanceId);
  };

  return (
    <group>
      <FlyTo focus={focus} />
      {/* opaque core: hides far-side dots and parked pulses */}
      <mesh>
        <sphereGeometry args={[GLOBE_R * 0.992, 64, 64]} />
        <meshBasicMaterial color="#04060d" />
      </mesh>

      {/* atmosphere */}
      <mesh scale={1.14}>
        <sphereGeometry args={[GLOBE_R, 64, 64]} />
        <shaderMaterial
          vertexShader={atmoVertex}
          fragmentShader={atmoFragment}
          side={BackSide}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </mesh>

      {/* land */}
      <instancedMesh key={dots.length} ref={dotMesh} args={[undefined, undefined, dots.length / 3]} frustumCulled={false}>
        <circleGeometry args={[0.0125, 6]} />
        <meshBasicMaterial color="#5b86ff" side={DoubleSide} transparent opacity={0.85} />
      </instancedMesh>

      {/* country borders + coastlines */}
      {borders && (
        <lineSegments frustumCulled={false}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[borderPos, 3]} />
          </bufferGeometry>
          <lineBasicMaterial color="#9ab8ff" transparent opacity={0.38} depthWrite={false} />
        </lineSegments>
      )}

      {/* country markers */}
      {labels && (
        <Suspense fallback={null}>
          {countries.map((c) => (
            <CountryMarker key={c.name} country={c} pos={c.pos} focused={focus?.name === c.name} />
          ))}
        </Suspense>
      )}

      {/* arcs */}
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[allSegments, 3]} />
        </bufferGeometry>
        <lineBasicMaterial
          color="#4f7cff"
          transparent
          opacity={selected === null ? 0.4 : 0.1}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </lineSegments>
      {hotSegments && (
        <lineSegments key={selected ?? -1}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[hotSegments, 3]} />
          </bufferGeometry>
          <lineBasicMaterial color="#ffd166" transparent opacity={0.9} depthWrite={false} blending={AdditiveBlending} />
        </lineSegments>
      )}

      {/* pulses */}
      <points ref={pulsePts} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[pulsePos, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#ffffff" size={0.05} sizeAttenuation transparent depthWrite={false} blending={AdditiveBlending} />
      </points>

      {/* data bars */}
      <instancedMesh
        ref={bars}
        args={[barGeo, undefined, CITIES.length]}
        frustumCulled={false}
        onPointerMove={move}
        onPointerOut={() => onHover(null)}
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId !== undefined) onSelect(e.instanceId === selected ? null : e.instanceId);
        }}
      >
        <meshBasicMaterial />
      </instancedMesh>

      {/* click on empty space clears the selection */}
      <mesh visible={false} onClick={() => onSelect(null)}>
        <sphereGeometry args={[GLOBE_R * 1.02, 16, 16]} />
      </mesh>
    </group>
  );
}
