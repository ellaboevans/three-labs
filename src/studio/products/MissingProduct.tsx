"use client";

/**
 * A product the setup names but this device does not have: usually one that arrived in a shared
 * link (links never carry pictures or models, ADR-004 "Share links as built"). The turntable shows
 * its outline at its real size, labelled, until the user imports the same file; the panel has the
 * button that does it.
 */
import { useEffect, useMemo } from "react";
import { Text } from "@react-three/drei";
import { BoxGeometry, EdgesGeometry } from "three";
import { cmToSet, pictureAspect, TURNTABLE_TOP, type SubjectState } from "./catalog";

export function MissingProduct({
  subject, importStatus, pictureStatus,
}: {
  subject: SubjectState;
  importStatus: string | null;
  pictureStatus: string | null;
}) {
  const ref =
    subject.id === "import" && subject.import && importStatus === "missing"
      ? { name: subject.import.name, heightCm: subject.import.heightCm, aspect: subject.import.aspect, verb: "import" }
      : subject.id === "picture" && subject.picture && pictureStatus === "missing"
        ? { name: subject.picture.name, heightCm: subject.picture.heightCm, aspect: pictureAspect(subject.picture), verb: "upload" }
        : null;
  const h = ref ? cmToSet(ref.heightCm) : 0;
  const w = ref ? Math.min(h * ref.aspect, 2.2) : 0;
  const has = ref !== null;
  const edges = useMemo(() => {
    if (!has) return null;
    const box = new BoxGeometry(w, h, w);
    const e = new EdgesGeometry(box);
    box.dispose();
    return e;
  }, [has, w, h]);
  useEffect(() => () => edges?.dispose(), [edges]);
  if (!ref || !edges) return null;
  return (
    <group position={[0, TURNTABLE_TOP, 0]}>
      <lineSegments geometry={edges} position={[0, h / 2, 0]}>
        <lineBasicMaterial color="#ffd7a1" transparent opacity={0.7} />
      </lineSegments>
      <Text
        font="/fonts/Geist-Regular.ttf"
        position={[0, h + 0.28, 0]}
        fontSize={0.16}
        maxWidth={3}
        textAlign="center"
        color="#ffd7a1"
        anchorX="center"
        anchorY="bottom"
      >
        {`Missing: ${ref.name}\n${ref.verb === "import" ? "import" : "upload"} it to restore`}
      </Text>
    </group>
  );
}
