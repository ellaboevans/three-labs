"use client";

/**
 * The editor's loading screen (ADR-015 "The editor's loading screen"): the studio's own (`LoadingScreen`,
 * README 1a "Front door"), from the first paint until the editor has opened its project, then it fades and
 * the editor is there. One element that stays while the things under it change (the code arriving, then
 * the editor opening what it keeps), so nothing flashes between steps.
 *
 * The steps are in `studio/edit/boot.ts`; whoever does one says so: `<EditorBootMark at="code" />` while the
 * code arrives, `useEditorBootReport()` in the editor's page.
 *
 * The picture is the first frame of the studio's own turntable clip (`public/landing`, ASSETS.md): what the
 * editor is for. Not a picture of the room: those show the flag, which is never a backdrop (RULES 5).
 * Nothing of the editor's code is needed to draw this (it is here before that code arrives).
 */
import { createContext, useContext, useLayoutEffect, useReducer, type ReactNode } from "react";
import { LoadingScreen } from "@/components/LoadingScreen";
import { PICTURES } from "@/components/landing/pictures";
import { EDITOR_BOOT_START, editorBootSentence, editorBootSteps, editorLoaderShown, nextEditorBoot, type EditorBootStage } from "@/studio/edit/boot";

const Report = createContext<(stage: EditorBootStage) => void>(() => {});

/** Says where opening the editor has got to. Outside the editor's page it does nothing. */
export const useEditorBootReport = () => useContext(Report);

/** Draws nothing: reports a stage for as long as it is rendered. */
export function EditorBootMark({ at }: { at: EditorBootStage }) {
  const report = useEditorBootReport();
  // before paint, so the loading screen never shows a step that is already over
  useLayoutEffect(() => report(at), [report, at]);
  return null;
}

/** Holds the stage for what is inside it, and draws the loading screen over it. */
export function EditorBoot({ children }: { children: ReactNode }) {
  const [boot, report] = useReducer(nextEditorBoot, EDITOR_BOOT_START);
  return (
    <Report.Provider value={report}>
      {children}
      <LoadingScreen data-editor-loading fixed shown={editorLoaderShown(boot)} picture={PICTURES.clipPoster} title="Setting up the editor" steps={editorBootSteps(boot)} sentence={editorBootSentence(boot)} />
    </Report.Provider>
  );
}
