import { StudioShell } from "@/components/StudioShell";

/**
 * The studio and its video editor share this layout: the studio is mounted here, not in a page, so it
 * keeps running (resting) while the editor's page is in front (ADR-015 "The editor as its own page").
 */
export default function StudioLayout({ children }: LayoutProps<"/studio">) {
  return <StudioShell>{children}</StudioShell>;
}
