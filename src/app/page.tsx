import Link from "next/link";

const DEMOS = [
  { href: "/viewer", title: "Object viewer", note: "Orbit, finishes, hotspots", ready: true },
  { href: "/physical-ui", title: "Physical UI", note: "Springs, weight, tactile controls (Rapier)", ready: true },
  { href: "/data-viz", title: "3D data viz", note: "Globe with arcs, 150k-point morphing cloud", ready: true },
  { href: "/studio", title: "Photo studio", note: "Softboxes, a glass bottle, real camera controls", ready: true },
  { href: "/shader-lab", title: "Shader lab", note: "Hologram, toon, liquid: raw GLSL", ready: true },
];

export default function Home() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-6 py-24">
      <h1 className="text-4xl font-semibold tracking-tight">Three Lab</h1>
      <p className="mt-3 text-neutral-500">
        Exploring 3D as a UI medium with Next.js + react-three-fiber.
      </p>
      <ul className="mt-12 grid gap-4 sm:grid-cols-2">
        {DEMOS.map((d) => (
          <li key={d.title}>
            <Link
              href={d.href}
              aria-disabled={!d.ready}
              className={`block rounded-2xl border border-neutral-200 p-6 transition dark:border-neutral-800 ${
                d.ready ? "hover:border-neutral-400 dark:hover:border-neutral-600" : "pointer-events-none opacity-40"
              }`}
            >
              <h2 className="font-medium">{d.title}</h2>
              <p className="mt-1 text-sm text-neutral-500">{d.note}</p>
              {!d.ready && <span className="mt-3 inline-block text-xs text-neutral-400">soon</span>}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
