"use client";

import dynamic from "next/dynamic";

const PhysicalUIScene = dynamic(() => import("./PhysicalUIScene"), {
  ssr: false,
  loading: () => (
    <div className="grid h-screen place-items-center bg-neutral-950 text-white/50">
      Loading physics…
    </div>
  ),
});

export default function PhysicalUIClient() {
  return <PhysicalUIScene />;
}
