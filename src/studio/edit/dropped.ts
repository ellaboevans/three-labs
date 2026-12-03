/**
 * What a file dropped on the editor's page is for (ADR-015 "A modern editor"): a logo, the music, or
 * neither. Only the route is decided here, from the name and type the browser gives; the file is
 * then checked as when it is chosen (`checkPicture` for a logo, `probeMusic` for a song: RULES 28).
 * Recordings are never taken this way: they come from the studio.
 */
export type DropKind = "picture" | "music";

export function dropKind(f: { name: string; type: string }): DropKind | null {
  const n = f.name.toLowerCase();
  if (/^image\/(png|jpeg|webp)$/.test(f.type) || /\.(png|jpe?g|webp)$/.test(n)) return "picture";
  if (f.type.startsWith("audio/") || /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/.test(n)) return "music";
  return null;
}
