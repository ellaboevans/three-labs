/**
 * The editor's clipboard (PRD-008 stage C): what Copy and Cut keep, for Paste, for this visit. It
 * lives in this page only: nothing is written to the computer's own clipboard, and nothing leaves
 * the page (RULES 2). Kept outside React so it survives closing and opening the editor.
 */
import type { Clipboard } from "./project";

let held: Clipboard | null = null;

export const getClipboard = (): Clipboard | null => held;
export const setClipboard = (c: Clipboard | null): void => {
  held = c;
};
