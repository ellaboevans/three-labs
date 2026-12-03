import EditorClient from "@/components/edit/EditorClient";

export const metadata = { title: "Video editor · Three Lab" };

/** The video editor (PRD-008, ADR-015): a page of its own, over the studio, which waits behind it. */
export default function EditorRoute() {
  return <EditorClient />;
}
