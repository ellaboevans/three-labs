"use client";

import dynamic from "next/dynamic";
import { rootStyle } from "./theme";

/** What shows while the editor's code arrives: its ground, so the page does not flash when it is ready. */
function Opening() {
  return (
    <div className="fixed inset-0 z-10 grid place-items-center text-[12.5px]" style={rootStyle} data-editor-loading>
      <span style={{ color: "var(--ed-text-3)" }}>Opening the editor…</span>
    </div>
  );
}

// The editor runs in the browser only (it reads files, decodes video and draws on canvases), and its
// code, with everything under studio/edit/, loads only when this page is opened (RULES 12, 28j).
// `theme.ts` is its colours alone: a few strings, no editor code.
const EditorPage = dynamic(() => import("./EditorPage"), { ssr: false, loading: () => <Opening /> });

export default function EditorClient() {
  return <EditorPage />;
}
