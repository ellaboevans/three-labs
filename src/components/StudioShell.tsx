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
 */
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import StudioClient from "./StudioClient";
import { EDITOR_PATH } from "@/studio/edit/handoff";

export function StudioShell({ children }: { children: ReactNode }) {
  const editorOpen = usePathname() === EDITOR_PATH;
  const [started, setStarted] = useState(!editorOpen);
  // from the first time the studio is shown, it stays (state from an earlier render, set during render)
  if (!started && !editorOpen) setStarted(true);
  return (
    <>
      {started ? (
        // hidden, not unmounted, while the editor is in front: the same size, so the canvas is not resized
        <div className={editorOpen ? "invisible fixed inset-0" : "fixed inset-0"} inert={editorOpen} aria-hidden={editorOpen || undefined} data-studio-shell>
          <StudioClient />
        </div>
      ) : null}
      {children}
    </>
  );
}
