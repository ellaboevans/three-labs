/**
 * Handing a recording from the studio to the editor's page (ADR-015 "The editor as its own page").
 *
 * "Edit video…" leaves the recording here and goes to the editor; the editor reads it once it has
 * checked it (`probeRecording`) and added it, then clears it. It never leaves this page's memory: the
 * move between the two pages is a client-side navigation, so nothing is uploaded or written anywhere
 * on the way (RULES 2). A reload loses a recording not yet taken, as closing a dialog did.
 *
 * This file is on the studio's main path, so it imports nothing (the editor's code loads only on its
 * page; a test checks both).
 */

/** The editor's address, and the studio's. */
export const EDITOR_PATH = "/studio/edit";
export const STUDIO_PATH = "/studio";

export interface Incoming {
  blob: Blob;
  name: string;
  /** Which hand-over this is: only that one is cleared, so a newer one is never lost. */
  id: number;
}

let pending: Incoming | null = null;
let count = 0;

/** The studio leaves a recording for the editor. */
export function handOver(blob: Blob, name: string): void {
  count += 1;
  pending = { blob, name, id: count };
}

/** The recording waiting for the editor, if any. Read, not taken: an effect that is run twice must see it both times. */
export function peekIncoming(): Incoming | null {
  return pending;
}

/** The editor has added it (or refused it with a reason): it is not offered again. */
export function clearIncoming(id: number): void {
  if (pending?.id === id) pending = null;
}
