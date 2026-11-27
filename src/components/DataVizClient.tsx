"use client";

import dynamic from "next/dynamic";

const DataVizScene = dynamic(() => import("./DataVizScene"), {
  ssr: false,
  loading: () => (
    <div className="grid h-screen place-items-center bg-neutral-950 text-white/50">
      Building dataset…
    </div>
  ),
});

export default function DataVizClient() {
  return <DataVizScene />;
}
