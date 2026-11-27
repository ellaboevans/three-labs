import { feature, mesh } from "topojson-client";
import type { Topology } from "topojson-specification";
import land from "world-atlas/land-110m.json";
// 50m (241 countries) rather than 110m (177): the coarser set drops microstates
// such as Singapore, Malta and the Maldives entirely.
import countries from "world-atlas/countries-50m.json";

export const GLOBE_R = 2;

/** lat/lon in degrees -> point on a sphere of radius r (y up, lon 0 toward +z). */
export function latLonToVec3(lat: number, lon: number, r = GLOBE_R): [number, number, number] {
  const phi = (lat * Math.PI) / 180;
  const lam = (lon * Math.PI) / 180;
  return [r * Math.cos(phi) * Math.sin(lam), r * Math.sin(phi), r * Math.cos(phi) * Math.cos(lam)];
}

type Ring = number[][];
type Poly = Ring[];

/** Rasterise the land polygons to an equirectangular mask (1 = land). */
function buildLandMask(w = 1440, h = 720) {
  const topo = land as unknown as Topology;
  const fc = feature(topo, topo.objects.land) as unknown as {
    features?: { geometry: { type: string; coordinates: unknown } }[];
    geometry?: { type: string; coordinates: unknown };
  };
  const geoms = fc.features ? fc.features.map((f) => f.geometry) : fc.geometry ? [fc.geometry] : [];

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  for (const g of geoms) {
    const polys: Poly[] =
      g.type === "MultiPolygon" ? (g.coordinates as Poly[]) : g.type === "Polygon" ? [g.coordinates as Poly] : [];
    for (const poly of polys) {
      for (const ring of poly) {
        ring.forEach(([lon, lat], i) => {
          const x = ((lon + 180) / 360) * w;
          const y = ((90 - lat) / 180) * h;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      }
    }
  }
  ctx.fill("evenodd");
  const data = ctx.getImageData(0, 0, w, h).data;
  return (lat: number, lon: number) => {
    const x = Math.min(w - 1, Math.max(0, Math.floor(((lon + 180) / 360) * w)));
    const y = Math.min(h - 1, Math.max(0, Math.floor(((90 - lat) / 180) * h)));
    return data[(y * w + x) * 4 + 3] > 127;
  };
}

/**
 * Fibonacci-sphere samples that fall on land. Returns xyz triples on the
 * sphere surface (radius GLOBE_R). Browser only (needs a canvas).
 */
export function landDots(samples = 26000): Float32Array {
  const isLand = buildLandMask();
  const out: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < samples; i++) {
    const y = 1 - (2 * (i + 0.5)) / samples; // 1..-1
    const lat = (Math.asin(y) * 180) / Math.PI;
    const lon = ((((i * golden) % (2 * Math.PI)) * 180) / Math.PI + 180) % 360 - 180;
    if (!isLand(lat, lon)) continue;
    const [x, py, z] = latLonToVec3(lat, lon);
    out.push(x, py, z);
  }
  return new Float32Array(out);
}

/**
 * Country borders and coastlines as LineSegments vertex pairs on the sphere.
 * Segments longer than `maxStepDeg` are subdivided along the great circle,
 * otherwise a straight chord would dip below the surface.
 */
export function countryBorders(maxStepDeg = 1.5): Float32Array {
  const topo = countries as unknown as Topology;
  const lines = mesh(
    topo,
    topo.objects.countries as unknown as Parameters<typeof mesh>[1],
  ) as unknown as { coordinates: number[][][] };
  const R = GLOBE_R * 1.0015;
  const out: number[] = [];

  const unit = (lon: number, lat: number): [number, number, number] => {
    const v = latLonToVec3(lat, lon, 1);
    return v;
  };

  for (const line of lines.coordinates) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = unit(line[i][0], line[i][1]);
      const b = unit(line[i + 1][0], line[i + 1][1]);
      const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
      const omega = Math.acos(dot);
      const steps = Math.max(1, Math.ceil(((omega * 180) / Math.PI) / maxStepDeg));
      const sinO = Math.sin(omega) || 1;
      let prev = a;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const wa = Math.sin((1 - t) * omega) / sinO;
        const wb = Math.sin(t * omega) / sinO;
        const p: [number, number, number] = [
          a[0] * wa + b[0] * wb,
          a[1] * wa + b[1] * wb,
          a[2] * wa + b[2] * wb,
        ];
        const len = Math.hypot(...p) || 1;
        const q: [number, number, number] = [p[0] / len, p[1] / len, p[2] / len];
        out.push(prev[0] * R, prev[1] * R, prev[2] * R, q[0] * R, q[1] * R, q[2] * R);
        prev = q;
      }
    }
  }
  return new Float32Array(out);
}

export interface CountryLabel {
  name: string;
  lat: number;
  lon: number;
  /** 0 = largest. Used to decide which labels show at a given zoom. */
  rank: number;
  /** Label size in world units: smaller countries get smaller text. */
  size: number;
}

const SHORT: Record<string, string> = {
  "United States of America": "USA",
  "Dem. Rep. Congo": "DR Congo",
  "Central African Rep.": "C.A.R.",
  "Bosnia and Herz.": "Bosnia",
  "Dominican Rep.": "Dominican Rep.",
};

/**
 * Every country (Antarctica excluded), placed at the bounding-box centre of
 * its largest landmass, ranked by size. Bbox centre is more robust than a
 * vertex mean for odd shapes, and good enough for a label.
 */
export function countryLabels(): CountryLabel[] {
  const topo = countries as unknown as Topology;
  const fc = feature(topo, topo.objects.countries) as unknown as {
    features: { properties: { name: string }; geometry: { type: string; coordinates: unknown } }[];
  };

  const out: { name: string; lat: number; lon: number; score: number }[] = [];
  for (const f of fc.features) {
    const g = f.geometry;
    const polys: Poly[] =
      g.type === "MultiPolygon" ? (g.coordinates as Poly[]) : g.type === "Polygon" ? [g.coordinates as Poly] : [];
    let best: { score: number; lat: number; lon: number } | null = null;
    for (const poly of polys) {
      const ring = poly[0];
      let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
      for (const [lon, lat] of ring) {
        minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
        minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
      }
      const lat = (minLat + maxLat) / 2;
      // Weight longitude span by cos(lat) so high-latitude countries aren't over-ranked.
      const score = (maxLon - minLon) * Math.cos((lat * Math.PI) / 180) * (maxLat - minLat);
      if (!best || score > best.score) best = { score, lat, lon: (minLon + maxLon) / 2 };
    }
    const name = f.properties?.name;
    if (best && name && name !== "Antarctica") {
      out.push({ name: SHORT[name] ?? name, ...best });
    }
  }
  return out
    .sort((a, b) => b.score - a.score)
    .map(({ name, lat, lon, score }, rank) => ({
      name,
      lat,
      lon,
      rank,
      size: Math.min(0.065, Math.max(0.03, 0.026 + Math.sqrt(score) * 0.0012)),
    }));
}
