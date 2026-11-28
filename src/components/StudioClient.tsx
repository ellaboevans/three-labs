"use client";

import dynamic from "next/dynamic";

// The entry screen and, once a mood is chosen, the studio itself. Client only (RULES 12).
const StudioApp = dynamic(() => import("./StudioApp"), {
  ssr: false,
  loading: () => (
    <div className="grid h-screen place-items-center bg-neutral-950 text-white/50">
      Setting up the studio…
    </div>
  ),
});

export default function StudioClient() {
  return <StudioApp />;
}
