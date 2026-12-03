"use client";

/**
 * The studio's home under `/studio` (ADR-015 "The editor as its own page"): the 3D studio lives in the
 * route's layout, not in a page, so it stays mounted while the video editor's page (`/studio/edit`)
 * is in front, resting and hidden, and is there as it was, undo and all, when the user comes back.
 *
 * It is not a page because of Cache Components: a page that is navigated away from is hidden with
 * React's Activity, which runs every effect's cleanup, as an unmount does
 * (`node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`). For the studio that would
 * tear down its renderer, its photographer and its listeners, then build them all again on return.
 *
 * The studio is started the first time `/studio` itself is shown: opening the editor's address
 * directly does not load a room behind it.
 *
 * Desktop only (RULES 1; README 1a "Front door"): a phone or tablet gets the "desktop only" screen and
 * neither the studio nor the editor is started, so none of their code is fetched. What the device is can
 * only be asked in the browser. Until it has been (the page as the server sent it), both the loading screen
 * and the "desktop only" screen are in the page and CSS shows the right one; then only the right one stays.
 * A studio that has started is never taken away again, whatever the device later reports.
 */
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { DesktopOnly } from "./DesktopOnly";
import StudioClient from "./StudioClient";
import { TOUCH_ONLY_QUERY } from "@/studio/boot";
import { EDITOR_PATH } from "@/studio/edit/handoff";

const watchDevice = (changed: () => void) => {
  const q = window.matchMedia(TOUCH_ONLY_QUERY);
  q.addEventListener("change", changed);
  return () => q.removeEventListener("change", changed);
};
const readDevice = () => (window.matchMedia(TOUCH_ONLY_QUERY).matches ? "touch" : "desktop");
const deviceUnknown = () => null;

export function StudioShell({ children }: { children: ReactNode }) {
  const editorOpen = usePathname() === EDITOR_PATH;
  // null on the server and until the page's script runs: a device is only known in the browser
  const device = useSyncExternalStore<"desktop" | "touch" | null>(watchDevice, readDevice, deviceUnknown);
  const desktop = device === "desktop";
  const [started, setStarted] = useState(false);
  // from the first time the studio is shown, it stays (state from an earlier render, set during render)
  if (!started && !editorOpen && desktop) setStarted(true);
  const turnedAway = device === "touch" && !started;
  return (
    <>
      {!desktop && !started ? <DesktopOnly pending={device === null} /> : null}
      {started || (device === null && !editorOpen) ? (
        // hidden, not unmounted, while the editor is in front: the same size, so the canvas is not resized
        <div className={editorOpen ? "invisible fixed inset-0" : "fixed inset-0"} inert={editorOpen} aria-hidden={editorOpen || undefined} data-studio-shell>
          <StudioClient run={started} />
        </div>
      ) : null}
      {turnedAway ? null : children}
    </>
  );
}
