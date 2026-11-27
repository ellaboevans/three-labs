"use client";

import dynamic from "next/dynamic";

const ViewerScene = dynamic(() => import("./ViewerScene"), {
  ssr: false,
  loading: () => (
    <div className="grid h-screen place-items-center bg-neutral-950 text-white/50">
      Loading scene…
    </div>
  ),
});

export default function ViewerClient() {
  return <ViewerScene />;
}
