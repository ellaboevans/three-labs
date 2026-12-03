import Link from "next/link";
import { Button } from "@/components/ui/button";

/**
 * The page's one action (docs/studio/LANDING.md, L1): the same label and the same target wherever it
 * appears, so it is written once. A server component: no client JavaScript.
 *
 * `prefetch={false}`: the studio is the heavy route (3D, the depth model, the encoder). A visitor who is only
 * reading must not fetch it in the background (LANDING P1); it is fetched when they hover or press.
 *
 * Press feedback (LANDING A3 to A6): named properties, not `transition: all`; the strong ease-out; 150 ms;
 * a press to 0.97 that reduced motion leaves out. Hover styles come from the Button and are gated for touch.
 */
export const OPEN_STUDIO = { href: "/studio", label: "Open the studio" } as const;

const PRESS =
  "transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:active:scale-100";

export function OpenStudio({ variant }: { variant: "primary" | "text" }) {
  return variant === "primary" ? (
    <Button asChild size="lg" className={`h-11 max-w-full rounded-xl px-4 text-base min-[360px]:px-5 ${PRESS}`}>
      <Link href={OPEN_STUDIO.href} prefetch={false}>
        {OPEN_STUDIO.label}
      </Link>
    </Button>
  ) : (
    <Button asChild variant="link" size="sm" className={`shrink-0 ${PRESS}`}>
      <Link href={OPEN_STUDIO.href} prefetch={false}>
        {OPEN_STUDIO.label}
      </Link>
    </Button>
  );
}
