import type { Shot } from "../../studio/shots";

/**
 * What the studio's own viewfinder prints for a shot, read from the shot itself (`src/studio/shots.ts`): its name, the
 * lens in millimetres and the aperture. The page never types these numbers; a test checks the format for every shot.
 */
export function shotReadout(shot: Pick<Shot, "label" | "pose">): string {
  return `${shot.label} · ${shot.pose.focal} mm · f/${shot.pose.aperture}`;
}
