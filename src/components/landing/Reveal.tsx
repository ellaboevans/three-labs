"use client";

import { inView } from "motion";
import { animate } from "motion/mini";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A cell that rises into place the first time it scrolls into view (Motion, motion.dev: `inView` and the small
 * `motion/mini` `animate`, which hands the animation to the browser's own engine, so it is compositor-driven and does not
 * block the main thread). Opacity and transform only; the strong ease-out; a stagger for what is inside.
 *
 * Anything inside marked `data-part` (the artwork's pieces) then rises in one after another, 50 ms apart, a beat after the
 * card, so a card arrives and then draws itself.
 *
 * Without script the cell is simply visible: the server renders it hidden and `globals.css` shows `[data-reveal]` under
 * `<noscript>` (page.tsx) and for `prefers-reduced-motion`. With reduced motion this does nothing at all.
 */
const EASE = [0.23, 1, 0.32, 1] as const;

export function Reveal({ i = 0, className, children }: { i?: number; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.style.opacity = "1";
      el.style.transform = "none";
      return;
    }
    const delay = Math.min(i, 5) * 0.06;
    const stop = inView(
      el,
      () => {
        stop();
        animate(el, { opacity: [0, 1], transform: ["translateY(22px)", "translateY(0px)"] }, { duration: 0.7, delay, ease: EASE });
        el.querySelectorAll<HTMLElement>("[data-part]").forEach((part, k) => {
          animate(part, { opacity: [0, 1], transform: ["translateY(12px) scale(0.96)", "translateY(0px) scale(1)"] }, { duration: 0.55, delay: delay + 0.25 + k * 0.05, ease: EASE });
        });
      },
      { margin: "0px 0px -10% 0px", amount: 0.12 },
    );
    return stop;
  }, [i]);

  return (
    <div ref={ref} data-reveal className={`h-full ${className ?? ""}`} style={{ opacity: 0, transform: "translateY(22px)" }}>
      {children}
    </div>
  );
}
