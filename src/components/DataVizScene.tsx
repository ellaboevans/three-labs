"use client";

import { useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, PerspectiveCamera } from "@react-three/drei";
import GlobeView, { type GlobeFocus } from "./GlobeView";
import { XIcon } from "@/components/ui/icons";
import CloudView from "./CloudView";
import { CITIES, LINKS } from "@/dataviz/cities";
import { CLUSTERS, PALETTE, type Layout } from "@/dataviz/cloud";
import { countryLabels, GLOBE_R, latLonToVec3 } from "@/dataviz/geo";

type View = "globe" | "cloud";

const LAYOUTS: { key: Layout; label: string }[] = [
  { key: "clusters", label: "Clusters" },
  { key: "sphere", label: "Sphere" },
  { key: "grid", label: "Grid" },
  { key: "galaxy", label: "Galaxy" },
];
const COUNTS = [50_000, 150_000, 300_000];

const pill = (active: boolean) =>
  `rounded-lg px-3 py-1.5 text-sm transition ${
    active ? "bg-white text-black" : "text-white/65 hover:bg-white/10"
  }`;

const css = (c: number[]) => `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`;

export default function DataVizScene() {
  const [view, setView] = useState<View>("globe");
  const [selected, setSelected] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [pulses, setPulses] = useState(true);
  const [borders, setBorders] = useState(true);
  const [labels, setLabels] = useState(true);
  const [query, setQuery] = useState("");
  const [countryFocus, setCountryFocus] = useState<GlobeFocus | null>(null);

  const countries = useMemo(
    () => countryLabels().map((c) => ({ ...c, pos: latLonToVec3(c.lat, c.lon, GLOBE_R * 1.006) })),
    [],
  );
  const sortedNames = useMemo(() => countries.map((c) => c.name).sort((a, b) => a.localeCompare(b)), [countries]);

  const goTo = (name: string) => {
    const c = countries.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
    if (!c) return false;
    setSelected(null);
    setCountryFocus((f) => ({ name: c.name, lat: c.lat, lon: c.lon, seq: (f?.seq ?? 0) + 1 }));
    return true;
  };
  const clearFocus = () => {
    setCountryFocus(null);
    setQuery("");
  };
  const [spin, setSpin] = useState(true);

  const [layout, setLayout] = useState<Layout>("clusters");
  const [count, setCount] = useState(150_000);
  const [pointSize, setPointSize] = useState(16);

  const focus = hover ?? selected;
  const city = focus !== null ? CITIES[focus] : null;
  const links = focus !== null ? LINKS.filter((l) => l.a === focus || l.b === focus) : [];

  return (
    <div className="relative h-screen w-full overflow-hidden bg-neutral-950 text-white">
      <Canvas dpr={[1, 2]} onPointerMissed={() => setSelected(null)}>
        <color attach="background" args={["#05060a"]} />
        {/* remounted per view so each one starts at a sensible distance */}
        <PerspectiveCamera
          key={`camera-${view}`}
          makeDefault
          fov={40}
          position={view === "globe" ? [0, 1.6, 7] : [0, 2.6, 13]}
        />
        {view === "globe" ? (
          <GlobeView
            selected={selected}
            hover={hover}
            onHover={setHover}
            onSelect={setSelected}
            pulses={pulses}
            borders={borders}
            labels={labels}
            countries={countries}
            focus={countryFocus}
          />
        ) : (
          <CloudView key={count} layout={layout} count={count} pointSize={pointSize} />
        )}
        <OrbitControls
          key={`controls-${view}`}
          enablePan={false}
          autoRotate={spin && hover === null && selected === null && countryFocus === null}
          autoRotateSpeed={view === "globe" ? 0.6 : 0.9}
          minDistance={view === "globe" ? 2.8 : 3}
          maxDistance={24}
        />
      </Canvas>

      <div className="absolute left-4 top-4 w-[19rem] max-w-[calc(100vw-2rem)] space-y-4 rounded-2xl border border-white/10 bg-black/40 p-4 backdrop-blur-xl">
        <div>
          <h1 className="text-base font-medium">3D Data Viz</h1>
          <p className="mt-1 text-xs text-white/50">
            {view === "globe"
              ? "Borders and labels for every country, instanced city bars and arcs. Search a country, hover a bar, click to focus."
              : `${count.toLocaleString()} points in a single draw call, morphing on the GPU.`}
          </p>
        </div>

        <div className="flex gap-1 rounded-xl bg-white/5 p-1">
          <button onClick={() => setView("globe")} className={pill(view === "globe")}>Globe</button>
          <button onClick={() => setView("cloud")} className={pill(view === "cloud")}>Cloud</button>
        </div>

        {view === "globe" ? (
          <div className="space-y-2 text-xs text-white/70">
            <div className="flex gap-1.5">
              <input
                list="country-names"
                value={query}
                placeholder={`Find a country (${countries.length})…`}
                onChange={(e) => {
                  setQuery(e.target.value);
                  goTo(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  const q = query.trim().toLowerCase();
                  const first = sortedNames.find((n) => n.toLowerCase().startsWith(q));
                  if (first) {
                    setQuery(first);
                    goTo(first);
                  }
                }}
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-white placeholder:text-white/35 focus:border-white/30 focus:outline-none"
              />
              {countryFocus && (
                <button onClick={clearFocus} aria-label="Clear country" className="grid place-items-center rounded-lg border border-white/10 px-2.5 hover:bg-white/10">
                  <XIcon size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <datalist id="country-names">
              {sortedNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            <label className="flex items-center justify-between">
              Country borders
              <input type="checkbox" checked={borders} onChange={(e) => setBorders(e.target.checked)} className="accent-white" />
            </label>
            <label className="flex items-center justify-between">
              Country labels
              <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} className="accent-white" />
            </label>
            <label className="flex items-center justify-between">
              Arc pulses
              <input type="checkbox" checked={pulses} onChange={(e) => setPulses(e.target.checked)} className="accent-white" />
            </label>
            <label className="flex items-center justify-between">
              Auto-rotate
              <input type="checkbox" checked={spin} onChange={(e) => setSpin(e.target.checked)} className="accent-white" />
            </label>
            {selected !== null && (
              <button onClick={() => setSelected(null)} className="w-full rounded-lg border border-white/10 py-1.5 hover:bg-white/10">
                Clear selection
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1">
              {LAYOUTS.map((l) => (
                <button key={l.key} onClick={() => setLayout(l.key)} className={pill(layout === l.key)}>
                  {l.label}
                </button>
              ))}
            </div>
            <div className="flex gap-1 rounded-xl bg-white/5 p-1">
              {COUNTS.map((c) => (
                <button key={c} onClick={() => setCount(c)} className={pill(count === c)}>
                  {c / 1000}k
                </button>
              ))}
            </div>
            <label className="block text-xs text-white/60">
              <span className="flex justify-between">
                Point size <span className="font-mono tabular-nums">{pointSize}</span>
              </span>
              <input type="range" min={6} max={60} step={1} value={pointSize}
                onChange={(e) => setPointSize(Number(e.target.value))} className="mt-1 w-full accent-white" />
            </label>
            <label className="flex items-center justify-between text-xs text-white/70">
              Auto-rotate
              <input type="checkbox" checked={spin} onChange={(e) => setSpin(e.target.checked)} className="accent-white" />
            </label>
            <div className="flex gap-1.5">
              {PALETTE.slice(0, CLUSTERS).map((c, i) => (
                <span key={i} className="h-2.5 flex-1 rounded-full" style={{ background: css(c) }} />
              ))}
            </div>
          </div>
        )}

        <p className="border-t border-white/10 pt-3 text-[11px] leading-snug text-white/35">
          All values here are synthetic, generated from a seeded random number generator. City
          positions are real; the numbers and links are not.
        </p>
      </div>

      {view === "globe" && city && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 w-72 -translate-x-1/2 rounded-2xl border border-white/10 bg-black/50 p-4 backdrop-blur-xl">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-medium">{city.name}</h2>
            <span className="font-mono text-2xl tabular-nums text-amber-300">{city.value}</span>
          </div>
          <p className="mt-1 text-xs text-white/50">
            {city.lat.toFixed(2)}°, {city.lon.toFixed(2)}° · synthetic traffic index
          </p>
          <p className="mt-2 text-xs text-white/60">
            {links.length} link{links.length === 1 ? "" : "s"}:{" "}
            {links.map((l) => CITIES[l.a === focus ? l.b : l.a].name).join(", ") || "none"}
          </p>
        </div>
      )}
    </div>
  );
}
