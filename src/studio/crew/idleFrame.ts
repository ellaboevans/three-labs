/**
 * A frame asked for only because the photographer's idle moved (ADR-005 "Photographer v2 adopted").
 * He is never in the camera's picture, so the screens' preview (`PreviewRender.tsx`) skips such a
 * frame instead of drawing the set again. The mark lasts until the frame has been drawn.
 */
import { addAfterEffect } from "@react-three/fiber";

let pending = false;
let hooked = false;

/** Call just before asking for an idle frame. */
export function markCrewIdleFrame() {
  pending = true;
  if (!hooked) {
    hooked = true;
    addAfterEffect(() => {
      pending = false;
    });
  }
}

/** Is the frame being drawn one that only the photographer's idle asked for? */
export function isCrewIdleFrame(): boolean {
  return pending;
}
