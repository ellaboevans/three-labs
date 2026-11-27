/**
 * Raw GLSL for the shader lab. Written for THREE.ShaderMaterial, so the
 * built-ins (position, normal, uv, modelMatrix, viewMatrix, projectionMatrix,
 * cameraPosition) are provided by three.js and not declared here.
 */

export type ShaderKey = "hologram" | "toon" | "liquid";

export interface ShaderDef {
  label: string;
  blurb: string;
  vertex: string;
  fragment: string;
  additive?: boolean;
  /** Draw an inverted-hull outline pass behind the mesh. */
  outline?: boolean;
  defaults: { color: string; intensity: number; speed: number };
  intensityLabel: string;
}

/* ------------------------------ Hologram ------------------------------ */

const hologramVertex = /* glsl */ `
uniform float uTime;
uniform float uSpeed;
uniform float uIntensity;
varying vec3 vWorldPos;
varying vec3 vNormal;

void main() {
  vec3 p = position;
  float t = uTime * uSpeed;

  // Thin horizontal bands that snap sideways, like a bad signal.
  float band = step(0.96, sin(p.y * 8.0 + t * 3.0) * 0.5 + 0.5);
  p.x += band * sin(t * 40.0) * 0.14 * uIntensity;

  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const hologramFragment = /* glsl */ `
uniform float uTime;
uniform float uSpeed;
uniform float uIntensity;
uniform vec3 uColor;
varying vec3 vWorldPos;
varying vec3 vNormal;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float t = uTime * uSpeed;

  // Edges glow, faces fade: fresnel.
  float fres = pow(1.0 - abs(dot(N, V)), 2.5);

  // Scanlines crawling up in world space.
  float scan = smoothstep(0.4, 1.0, sin(vWorldPos.y * 70.0 - t * 6.0) * 0.5 + 0.5);

  float flicker = 0.9 + 0.1 * sin(t * 53.0) * sin(t * 17.0);
  float alpha = (fres * 1.6 + scan * 0.25 + 0.08) * flicker * (0.5 + uIntensity);

  vec3 col = uColor * (0.6 + fres * 1.4) + vec3(0.3, 0.5, 0.6) * scan * 0.3;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

/* -------------------------------- Toon -------------------------------- */

const toonVertex = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vNormal;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const toonFragment = /* glsl */ `
uniform float uIntensity; // 0..1 -> 2..6 light bands
uniform vec3 uColor;
varying vec3 vWorldPos;
varying vec3 vNormal;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(vec3(0.6, 0.8, 0.5));

  // Quantise the diffuse term into flat bands.
  float ndl = dot(N, L) * 0.5 + 0.5;
  float steps = floor(2.0 + uIntensity * 4.0);
  float q = floor(ndl * steps) / steps;
  vec3 col = uColor * (0.25 + q * 0.9);

  // Hard specular dot.
  vec3 H = normalize(L + V);
  col += step(0.97, dot(N, H)) * 0.8;

  // Hard rim on the lit side.
  float rim = step(0.62, 1.0 - dot(N, V)) * step(0.4, ndl);
  col += uColor * rim * 0.35;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

// Inverted hull: the same mesh, pushed out along its normals, back faces only.
export const outlineVertex = /* glsl */ `
uniform float uOutline;
void main() {
  vec3 p = position + normal * uOutline;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

export const outlineFragment = /* glsl */ `
void main() {
  gl_FragColor = vec4(vec3(0.02, 0.02, 0.04), 1.0);
  #include <colorspace_fragment>
}
`;

/* ------------------------------- Liquid ------------------------------- */

const liquidVertex = /* glsl */ `
uniform float uTime;
uniform float uSpeed;
uniform float uIntensity;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vField;

// Cheap blobby field: two octaves of products of sines.
float field(vec3 p, float t) {
  float n = sin(p.x * 2.1 + t) * sin(p.y * 2.4 - t * 1.3) * sin(p.z * 2.0 + t * 0.8);
  n += 0.5 * sin(p.x * 4.3 - t * 1.7) * sin(p.y * 3.9 + t * 1.1) * sin(p.z * 4.7 - t * 0.9);
  return n;
}

vec3 displace(vec3 p, vec3 n, float t) {
  return p + n * field(p, t) * 0.5 * uIntensity;
}

void main() {
  float t = uTime * uSpeed;
  vec3 n0 = normalize(normal);

  // Displacing vertices makes the old normals wrong. Rebuild them by
  // displacing two nearby points and crossing the resulting tangents.
  vec3 up = abs(n0.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 tg = normalize(cross(n0, up));
  vec3 bt = normalize(cross(n0, tg));
  float e = 0.02;

  vec3 d0 = displace(position, n0, t);
  vec3 d1 = displace(position + tg * e, n0, t);
  vec3 d2 = displace(position + bt * e, n0, t);
  vec3 nn = normalize(cross(d1 - d0, d2 - d0));
  if (dot(nn, n0) < 0.0) nn = -nn;

  vField = field(position, t);
  vWorldPos = (modelMatrix * vec4(d0, 1.0)).xyz;
  vNormal = normalize(mat3(modelMatrix) * nn);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
}
`;

const liquidFragment = /* glsl */ `
uniform float uTime;
uniform float uSpeed;
uniform vec3 uColor;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vField;

// Cosine palette: smooth rainbow, a stand-in for thin-film interference.
vec3 palette(float t) {
  return 0.5 + 0.5 * cos(6.28318 * (vec3(1.0) * t + vec3(0.0, 0.33, 0.67)));
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(vec3(0.5, 0.9, 0.6));

  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.0);
  vec3 irid = palette(fres * 1.2 + vField * 0.35 + uTime * uSpeed * 0.05);

  float diff = max(dot(N, L), 0.0) * 0.5 + 0.5;
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 90.0);

  vec3 col = mix(uColor, irid, 0.35 + 0.65 * fres) * diff + spec;

  // Fake environment: tint by where the reflection vector points.
  vec3 R = reflect(-V, N);
  col += irid * (R.y * 0.5 + 0.5) * 0.25;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export const SHADERS: Record<ShaderKey, ShaderDef> = {
  hologram: {
    label: "Hologram",
    blurb: "Fresnel rim, scanlines, glitch bands, additive blending.",
    vertex: hologramVertex,
    fragment: hologramFragment,
    additive: true,
    defaults: { color: "#38e8ff", intensity: 0.5, speed: 1 },
    intensityLabel: "Glitch",
  },
  toon: {
    label: "Toon",
    blurb: "Quantised light bands, hard specular, inverted-hull outline.",
    vertex: toonVertex,
    fragment: toonFragment,
    outline: true,
    defaults: { color: "#ff7a59", intensity: 0.4, speed: 1 },
    intensityLabel: "Bands",
  },
  liquid: {
    label: "Liquid",
    blurb: "Vertex displacement with rebuilt normals and an iridescent palette.",
    vertex: liquidVertex,
    fragment: liquidFragment,
    defaults: { color: "#14143a", intensity: 0.6, speed: 1 },
    intensityLabel: "Wobble",
  },
};
