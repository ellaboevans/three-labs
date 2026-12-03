import { redirect } from "next/navigation";

// Temporary: the studio is the main app (docs/studio/LANDING.md, D1). Until the landing page exists,
// the front door sends visitors straight to it. A 307, not a permanent redirect, so it can change.
export default function Home() {
  redirect("/studio");
}
