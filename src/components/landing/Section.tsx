import type { CSSProperties, ReactNode } from "react";

/**
 * One section of the landing page (docs/studio/PRD-009): the same column, gutter, eyebrow and heading scale everywhere.
 * The eyebrow is the section's name in the nav, in the studio's mono face. A server component. The heading is an h2 (the
 * page's one h1 is the hero) and names the section for screen readers; `id` is the anchor the nav points at.
 */
export function Section({ id, eyebrow, title, lede, children }: { id: string; eyebrow: string; title: string; lede: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mx-auto w-full max-w-[1220px] scroll-mt-20 px-5 py-20 sm:py-28">
      <div className="lp-reveal" style={{ "--i": 0 } as CSSProperties}>
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--lp-brass)]">{eyebrow}</p>
        <h2 id={`${id}-title`} className="mt-4 max-w-[17ch] text-balance text-[clamp(2rem,4.6vw,3.5rem)] leading-[1.02] font-medium tracking-[-0.035em] [overflow-wrap:anywhere]">
          {title}
        </h2>
        <p className="mt-5 max-w-[52ch] text-pretty text-lg text-[var(--lp-muted)]">{lede}</p>
      </div>
      <div className="mt-12 sm:mt-14">{children}</div>
    </section>
  );
}

/** A cell that reveals as it scrolls into view. The reveal sits on this wrapper so a card's own hover lift is not overridden by it. */
export function Reveal({ i = 0, className, children }: { i?: number; className?: string; children: ReactNode }) {
  return (
    <div className={`lp-reveal h-full ${className ?? ""}`} style={{ "--i": i } as CSSProperties}>
      {children}
    </div>
  );
}
