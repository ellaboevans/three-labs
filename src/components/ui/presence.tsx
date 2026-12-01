"use client";

/**
 * How every dialog in the app comes and goes (2026-12-01): the backdrop fades in while the panel
 * rises a few pixels and settles from a touch smaller; on closing, both ease back out, a little
 * quicker. Same curves as the dock's cards (`globals.css`), so the app moves as one thing.
 *
 * Usage, wherever a dialog is shown on a condition:
 *
 *   <Presence>{open && <SomeDialog … />}</Presence>
 *
 * and, inside the dialog, `dialog-backdrop` on the full-window layer and `dialog-panel` on the
 * panel. When the condition turns false, `Presence` keeps showing the last thing it was given, marked
 * `data-presence="closed"` and `inert` (nothing in it can be clicked or focused), until the panel's
 * closing animation ends; then it lets it go. Opening again during that time picks up from there.
 *
 * Reduced motion: with the system setting, or the studio's own "Reduce motion" switch
 * (`data-reduce-motion="on"` on the studio), the CSS draws no animation and `Presence` sees that
 * and lets go at once. Nothing here reads a clock during render.
 *
 * A dialog that listens for Escape or moves focus should read `usePresenceClosing()` and stand down
 * while it is closing, so a second Escape reaches whatever is underneath.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/** The closing animation's length, as in `globals.css` (`dialog-panel-out`). A test checks they agree. */
export const DIALOG_EXIT_MS = 200;
/** The opening animation's length, as in `globals.css` (`dialog-panel-in`). */
export const DIALOG_ENTER_MS = 340;

const Closing = createContext(false);
/** True while the dialog this is called in is animating out. */
export const usePresenceClosing = () => useContext(Closing);

const isShown = (n: ReactNode) => n !== null && n !== undefined && n !== false && n !== "";

export function Presence({ children }: { children: ReactNode }) {
  const present = isShown(children);
  // the last thing shown, kept for the closing animation (React's "store information from previous renders")
  const [kept, setKept] = useState<ReactNode>(present ? children : null);
  if (present && kept !== children) setKept(children);
  const closing = !present && isShown(kept);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!closing) return;
    const el = box.current;
    const panel = el?.querySelector<HTMLElement>(".dialog-panel");
    const animated = !!panel && getComputedStyle(panel).animationName !== "none";
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setKept(null);
    };
    const onEnd = (e: AnimationEvent) => {
      if (e.target === panel) finish();
    };
    el?.addEventListener("animationend", onEnd);
    // a safety net: a panel that never reports its end (hidden tab, no animation) still goes
    const t = window.setTimeout(finish, animated ? DIALOG_EXIT_MS + 80 : 0);
    return () => {
      el?.removeEventListener("animationend", onEnd);
      window.clearTimeout(t);
    };
  }, [closing]);

  if (!present && !closing) return null;
  return (
    // display: contents, so the dialog lays itself out exactly as it would without this wrapper
    <div ref={box} className="contents" data-presence={present ? "open" : "closed"} inert={closing}>
      <Closing.Provider value={closing}>{present ? children : kept}</Closing.Provider>
    </div>
  );
}
