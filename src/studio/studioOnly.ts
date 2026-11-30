/**
 * Parts drawn only in Studio view: the light stands and softboxes, the black cards, the camera on its
 * tripod and its cable, the photographer. They carry this tag so that the camera's own picture of the
 * set (workstation/PreviewRender.tsx) can leave them out, as the real camera view does.
 */
export const STUDIO_ONLY = { studioOnly: true } as const;
/** The same, and named, so a development check can hide just the photographer. */
export const STUDIO_ONLY_PHOTOGRAPHER = { studioOnly: true, studioKind: "photographer" } as const;
