"use client";

import dynamic from "next/dynamic";
import { BootMark, StudioBoot } from "./StudioBoot";

// The entry screen and, once a mood is chosen, the studio itself. Client only (RULES 12).
const StudioApp = dynamic(() => import("./StudioApp"), {
  ssr: false,
  loading: () => <BootMark at="code" />,
});

/**
 * The loading screen (`StudioBoot`) is drawn here, over the studio's own code, so it is in the page the
 * server sends and stays as one element until the room is drawn. `run` is false until the device is known
 * to be a computer (`StudioShell`): until then only the loading screen is here and nothing is fetched.
 */
export default function StudioClient({ run = true }: { run?: boolean }) {
  return <StudioBoot>{run ? <StudioApp /> : null}</StudioBoot>;
}
