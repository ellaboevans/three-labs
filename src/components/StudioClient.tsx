"use client";

import dynamic from "next/dynamic";

const StudioScene = dynamic(() => import("./StudioScene"), {
  ssr: false,
  loading: () => (
    <div className="grid h-screen place-items-center bg-neutral-950 text-white/50">
      Setting up the studio…
    </div>
  ),
});

export default function StudioClient() {
  return <StudioScene />;
}
