import type { ReactNode } from "react";

/**
 * One section of the landing page (docs/studio/PRD-009): the same column, gutter and heading scale everywhere, so
 * the sections read as one page. A server component; the heading is an h2 (the page's one h1 is the hero), and the
 * section is named by it for screen readers. `id` is the anchor the page's tabs will point at.
 */
export function Section({ id, title, lede, children }: { id: string; title: string; lede: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mx-auto w-full max-w-[1220px] scroll-mt-6 px-5 py-16 sm:py-24">
      <h2 id={`${id}-title`} className="max-w-[22ch] text-balance text-3xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-4xl">
        {title}
      </h2>
      <p className="mt-4 max-w-[56ch] text-pretty text-lg text-muted-foreground">{lede}</p>
      <div className="mt-10">{children}</div>
    </section>
  );
}
