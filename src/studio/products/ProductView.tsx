"use client";

/** Draws whichever product the scene document names, standing at the origin (the turntable top). */
import type { SubjectState } from "./catalog";
import { Bottle } from "./Bottle";
import { Imported } from "./Imported";
import { Picture } from "./picture/PictureMesh";
import { Ring } from "./Ring";
import { Watch } from "./Watch";

export function ProductView({ subject, transmission }: { subject: SubjectState; transmission: boolean }) {
  switch (subject.id) {
    case "bottle":
      return <Bottle params={subject.bottle} transmission={transmission} />;
    case "watch":
      return <Watch params={subject.watch} />;
    case "ring":
      return <Ring params={subject.ring} />;
    case "import":
      return subject.import ? <Imported importRef={subject.import} /> : null;
    case "picture":
      return subject.picture ? <Picture pictureRef={subject.picture} /> : null;
  }
}
