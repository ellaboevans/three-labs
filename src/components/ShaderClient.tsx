"use client";

import dynamic from "next/dynamic";

const ShaderScene = dynamic(() => import("./ShaderScene"), {
  ssr: false,
  loading: () => (
    <div className="grid h-screen place-items-center bg-neutral-950 text-white/50">
      Compiling shaders…
    </div>
  ),
});

export default function ShaderClient() {
  return <ShaderScene />;
}
