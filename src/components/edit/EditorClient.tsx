"use client";

import dynamic from "next/dynamic";
import { EditorBoot, EditorBootMark } from "./EditorBoot";

// The editor runs in the browser only (it reads files, decodes video and draws on canvases), and its
// code, with everything under studio/edit/ but the loading screen's few sentences (`boot.ts`), loads
// only when this page is opened (RULES 12, 28j).
const EditorPage = dynamic(() => import("./EditorPage"), { ssr: false, loading: () => <EditorBootMark at="code" /> });

/**
 * The loading screen (`EditorBoot`) is drawn here, over the editor's own code, so it is in the page the
 * server sends and stays as one element until the editor has opened its project.
 */
export default function EditorClient() {
  return (
    <EditorBoot>
      <EditorPage />
    </EditorBoot>
  );
}
