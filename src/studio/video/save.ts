/**
 * Writing a video to a file the user picked (ADR-014 §3, ADR-015 §5): shared by the recorder and
 * the editor's export. Loaded only with them.
 */
import type { StreamTargetChunk } from "mediabunny";

/**
 * The picked file as a stream Mediabunny can write to, which keeps what was written only when told
 * to. Mediabunny closes its stream when it is cancelled too, and closing a file stream commits it:
 * so a cancel would have left half a video behind. Here, a close before `commit()` throws it away.
 */
export async function fileStream(handle: FileSystemFileHandle) {
  // the save dialog makes an empty file for a new name; an existing file keeps its old contents until a commit
  const wasNew = (await handle.getFile()).size === 0;
  const out = await handle.createWritable();
  let keep = false;
  const stream = new WritableStream<StreamTargetChunk>({
    write: (c) => out.write({ type: "write", position: c.position, data: c.data }),
    close: () => (keep ? out.close() : out.abort()),
    abort: (reason) => out.abort(reason),
  });
  return {
    stream,
    commit: () => {
      keep = true;
    },
    /** After a cancel: remove the empty file the dialog made (never a file that was there before). */
    discard: async () => {
      try {
        await out.abort();
      } catch {
        /* already closed */
      }
      if (!wasNew) return;
      try {
        await (handle as unknown as { remove?: () => Promise<void> }).remove?.();
      } catch {
        /* not every browser lets a page remove a file it saved; it stays, empty */
      }
    },
  };
}
