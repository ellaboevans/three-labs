import { mulberry32 } from "@/studio/rng";

export interface City {
  name: string;
  lat: number;
  lon: number;
  /** Synthetic "traffic" in arbitrary units (0..100). Not real data. */
  value: number;
}

const RAW: [string, number, number][] = [
  ["New York", 40.71, -74.01], ["Los Angeles", 34.05, -118.24], ["San Francisco", 37.77, -122.42],
  ["Toronto", 43.65, -79.38], ["Mexico City", 19.43, -99.13], ["Lima", -12.05, -77.04],
  ["São Paulo", -23.55, -46.63], ["Buenos Aires", -34.6, -58.38], ["London", 51.51, -0.13],
  ["Paris", 48.86, 2.35], ["Berlin", 52.52, 13.4], ["Madrid", 40.42, -3.7],
  ["Moscow", 55.76, 37.62], ["Istanbul", 41.01, 28.98], ["Cairo", 30.04, 31.24],
  ["Lagos", 6.52, 3.38], ["Nairobi", -1.29, 36.82], ["Johannesburg", -26.2, 28.05],
  ["Dubai", 25.2, 55.27], ["Mumbai", 19.08, 72.88], ["Delhi", 28.61, 77.21],
  ["Bangalore", 12.97, 77.59], ["Bangkok", 13.76, 100.5], ["Singapore", 1.35, 103.82],
  ["Jakarta", -6.21, 106.85], ["Hong Kong", 22.32, 114.17], ["Beijing", 39.9, 116.41],
  ["Shanghai", 31.23, 121.47], ["Seoul", 37.57, 126.98], ["Tokyo", 35.68, 139.69],
  ["Sydney", -33.87, 151.21],
];

const rand = mulberry32(7);

export const CITIES: City[] = RAW.map(([name, lat, lon]) => ({
  name,
  lat,
  lon,
  value: Math.round(15 + rand() ** 1.6 * 85),
}));

export interface Link {
  a: number;
  b: number;
  weight: number;
}

/** Each city links to 2 other cities; duplicates collapse. Seeded, so stable. */
export const LINKS: Link[] = (() => {
  const seen = new Set<string>();
  const out: Link[] = [];
  const r = mulberry32(21);
  CITIES.forEach((_, a) => {
    for (let k = 0; k < 2; k++) {
      const b = Math.floor(r() * CITIES.length);
      if (b === a) continue;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ a, b, weight: 0.3 + r() * 0.7 });
    }
  });
  return out;
})();
