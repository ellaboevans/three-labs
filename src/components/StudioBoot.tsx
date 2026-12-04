"use client";

/**
 * The studio's loading screen (README 1a "Front door"): one screen from the first paint until the room's
 * first frame is drawn, then it fades and the studio is there. It says what is really happening, in three
 * steps (`studio/boot.ts`): the code, the chosen room's light, the set. No timer and no invented percentage.
 *
 * It is one element that stays mounted while the things under it change (the code arriving, the room, the
 * scene), so nothing flashes between steps. Whoever does a step says so with `<BootMark at="…" />` or
 * `useBootReport()`; the entry screen reports `entry` and the loading screen stands down for it.
 *
 * The picture is the studio's own capture of the Bottle (`public/landing`, ASSETS.md), the same file the
 * landing page's hero shows. Not a picture of the room: those show the flag, which is never a backdrop and
 * never has words over it (RULES 5). The screen itself is `LoadingScreen`, which the video editor's opening
 * shares (`edit/EditorBoot.tsx`): plain HTML and CSS, nothing of three.js is needed to draw it.
 */
import { createContext, useContext, useLayoutEffect, useReducer, type ReactNode } from "react";
import { LoadingScreen } from "@/components/LoadingScreen";
import { PICTURES } from "@/components/landing/pictures";
import { BOOT_START, bootSentence, bootSteps, loaderShown, nextBoot, type BootReport, type BootStage, type BootState } from "@/studio/boot";
import type { Mood } from "@/studio/mood";

const Report = createContext<(r: BootReport) => void>(() => {});

/** Says where opening has got to. Outside the studio (a test, a story) it does nothing. */
export const useBootReport = () => useContext(Report);

/** Draws nothing: reports a stage for as long as it is rendered. Put it where a "Loading…" line would go. */
export function BootMark({ at, mood }: { at: BootStage; mood?: Mood }) {
  const report = useBootReport();
  // before paint, so the loading screen never shows a step that is already over
  useLayoutEffect(() => report({ stage: at, mood }), [report, at, mood]);
  return null;
}

/** Holds the stage for what is inside it, and draws the loading screen over it. */
export function StudioBoot({ children }: { children: ReactNode }) {
  const [boot, report] = useReducer(nextBoot, BOOT_START);
  return (
    <Report.Provider value={report}>
      {children}
      <StudioLoader boot={boot} />
    </Report.Provider>
  );
}

function StudioLoader({ boot }: { boot: BootState }) {
  return <LoadingScreen data-studio-loader shown={loaderShown(boot)} picture={PICTURES.heroBottle} title="Setting up the studio" steps={bootSteps(boot)} sentence={bootSentence(boot)} />;
}
