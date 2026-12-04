"use client";

/**
 * "Clear data on this device", with a confirmation (owner's request, 2026-12-03). Nothing the studio keeps ever leaves the
 * browser, so this is the only way to remove it, and it cannot be undone: the dialog says so and lists what goes before it
 * does anything. It is offered in the studio (the Share card) and in the video editor (its header), both using this one
 * component. The work is `studio/clearData.ts`; afterwards the page reloads, because what is running still holds the old data.
 */
import { useState } from "react";
import { clearDeviceData, CLEARED_THINGS } from "@/studio/clearData";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type Phase = { kind: "ask" } | { kind: "working" } | { kind: "failed"; parts: string[] };

export function ClearDataDialog({
  trigger,
  dark = false,
  /** Called just before the page reloads (the editor has nothing to save by then; the studio neither). */
  onCleared,
}: {
  /** The button that opens the question: the caller styles it to match where it sits. */
  trigger: React.ReactNode;
  /** The studio's own panels are always dark; give the dialog the dark tokens there. */
  dark?: boolean;
  onCleared?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "ask" });
  const working = phase.kind === "working";

  const run = async () => {
    setPhase({ kind: "working" });
    const r = await clearDeviceData();
    if (r.failed.length > 0) {
      setPhase({ kind: "failed", parts: r.failed });
      return;
    }
    onCleared?.();
    window.location.reload();
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (working) return; // not while it is removing things
        setOpen(o);
        if (!o) setPhase({ kind: "ask" });
      }}
    >
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent className={cn(dark && "dark")} data-clear-data>
        <AlertDialogHeader>
          <AlertDialogTitle>Clear everything kept on this device?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3">
              <p>This removes, from this browser only:</p>
              <ul className="list-disc space-y-1 pl-5">
                {CLEARED_THINGS.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
              <p className="font-medium text-foreground">
                It cannot be undone. Nothing was ever sent to a server, so there is no copy to get back.
              </p>
              <p>Save your video project to a file first if you want to keep it. The page reloads when this is done.</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {phase.kind === "failed" && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
            This browser would not let go of: {phase.parts.join(", ")}. Close other tabs of this site and try again, or clear the site&apos;s data in the browser&apos;s settings.
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={working}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={working}
            onClick={(e) => {
              e.preventDefault(); // stay open while it works
              void run();
            }}
          >
            {working ? <Spinner /> : null}
            {working ? "Clearing…" : phase.kind === "failed" ? "Try again" : "Clear everything"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
