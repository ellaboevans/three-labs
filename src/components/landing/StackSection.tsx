import { Reveal, Section } from "./Section";
import { STACK_LOGOS } from "./stackLogos";

/**
 * "Built with" (portfolio note). The tools the studio is made with, each named, and shown with its own mark where
 * Simple Icons (CC0) has one, as attribution (owner's decision, 2026-12-04; RULES 10, 16a, ASSETS.md "Tool logos").
 * Entries without a mark (drei, Rapier, Sileo…) stay words. The marks are inline SVG, drawn in the page's text colour.
 * Every entry is a package in `package.json`, a tool the docs record (ADR-005, ASSETS.md) or the host. A server component.
 */
const GROUPS: { title: string; note: string; items: { name: string; what: string }[] }[] = [
  {
    title: "The site",
    note: "What the page and the studio run on.",
    items: [
      { name: "Next.js", what: "App Router, static pages and share images" },
      { name: "React", what: "with the React Compiler lint rules" },
      { name: "TypeScript", what: "strict, across the whole studio" },
      { name: "Vercel", what: "hosting and page-view counts" },
    ],
  },
  {
    title: "The room, in 3D",
    note: "Drawn in your browser, on your graphics card.",
    items: [
      { name: "three.js", what: "the renderer" },
      { name: "React Three Fiber", what: "the scene as components" },
      { name: "drei", what: "helpers for cameras and controls" },
      { name: "postprocessing", what: "depth of field and bloom" },
      { name: "three-gpu-pathtracer", what: "the path-traced Render" },
      { name: "Rapier", what: "physics for the props" },
      { name: "xatlas", what: "unwrapping surfaces for the baked light" },
    ],
  },
  {
    title: "The interface",
    note: "Controls, type and motion.",
    items: [
      { name: "Tailwind CSS", what: "all the styling" },
      { name: "shadcn/ui", what: "the controls" },
      { name: "Radix UI", what: "accessible parts underneath" },
      { name: "Phosphor Icons", what: "the one icon set" },
      { name: "Geist", what: "the typeface" },
      { name: "Motion", what: "the page's reveals" },
      { name: "Sileo", what: "toasts" },
    ],
  },
  {
    title: "On your device",
    note: "The heavy work, with nothing uploaded.",
    items: [
      { name: "Mediabunny", what: "encodes your video files" },
      { name: "ONNX Runtime Web", what: "runs the depth model for Relief" },
    ],
  },
  {
    title: "Made outside the code",
    note: "Built once, then shipped as files.",
    items: [
      { name: "Blender", what: "where the photographer was built" },
      { name: "MPFB", what: "the MakeHuman add-on for the body" },
      { name: "Quaternius animations", what: "the walk cycle, CC0" },
    ],
  },
];

export function StackSection() {
  return (
    <Section
      id="built-with"
      eyebrow="Built with"
      title="The tools behind it."
      lede="Big Studio is a portfolio project. Here is what it is made with, from the page you are reading to the room you walk into."
    >
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-6">
        {GROUPS.map((g, i) => (
          <li key={g.title} className={i < 3 ? "lg:col-span-2" : "md:col-span-1 lg:col-span-3"}>
            <Reveal i={i}>
              <div className="lp-card h-full p-5">
                <h3 className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--lp-brass)]">{g.title}</h3>
                <p className="mt-2 text-sm text-[var(--lp-muted)]">{g.note}</p>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {g.items.map((t) => (
                    <li key={t.name} title={t.what} className="flex items-center gap-2 rounded-full border border-[var(--lp-line)] px-3 py-1 text-sm">
                      {STACK_LOGOS[t.name] ? (
                        <svg viewBox="0 0 24 24" aria-hidden className="size-4 shrink-0 fill-current text-[var(--lp-muted)]">
                          <path d={STACK_LOGOS[t.name]} />
                        </svg>
                      ) : null}
                      {t.name}
                    </li>
                  ))}
                </ul>
                <dl className="sr-only">
                  {g.items.map((t) => (
                    <div key={t.name}>
                      <dt>{t.name}</dt>
                      <dd>{t.what}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </Reveal>
          </li>
        ))}
      </ul>
    </Section>
  );
}
