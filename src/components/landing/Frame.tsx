import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { pictureUrl, type LandingPicture } from "./pictures";

/**
 * A studio picture framed like a viewfinder (globals.css, `.lp-frame`): rounded, hairline-edged, with corner marks unless
 * `plain`, and an optional readout. The box's shape comes from `className` (an aspect ratio or a cell), so the space is
 * reserved before the picture loads (LANDING S1); the picture fills it. A server component.
 */
export function Frame({
  picture,
  readout,
  className,
  sizes,
  plain = false,
  priority = false,
  children,
}: {
  picture: LandingPicture;
  readout?: string;
  className?: string;
  sizes: string;
  plain?: boolean;
  priority?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cn("lp-frame", className)} data-plain={plain || undefined}>
      <Image src={pictureUrl(picture)} alt={picture.alt} fill unoptimized priority={priority} sizes={sizes} className="object-cover" />
      {readout ? <span className={cn("lp-readout", plain ? "bottom-3 left-3" : "bottom-9 left-9")}>{readout}</span> : null}
      {children}
    </div>
  );
}
