"use client";

/**
 * The studio's front door (PRD-001 R12–R13, ADR-002 "Moods").
 *
 * 1. No mood chosen yet on this device, or the user asked to change it: the entry screen.
 * 2. A mood is chosen: fetch that mood's room (its lightmap; nothing of the other mood), then
 *    show the studio. From then on the mood is fixed for the session.
 *
 * The store (the scene document) is created here, before the room, so the setup survives a
 * change of mood: "Change mood…" saves it, reloads the page and lands on the entry screen.
 *
 * A shared link (`#s=…`, ADR-004 "Share links as built") is read first, strictly, and opened once a
 * mood is known: straight away when it was made in this device's remembered mood, otherwise after
 * the entry screen, which says which room it was made in. The fragment is then cleared, so a reload
 * does not open it again over later changes.
 */
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { MoodEntry } from "./MoodEntry";
import { BootMark } from "./StudioBoot";
import { isMood, MOOD_SPECS, type Mood } from "@/studio/mood";
import { primeQuality } from "@/studio/qualityRuntime";
import { loadRoom, type RoomAssets } from "@/studio/roomLight";
import { createStudioStore, useStudio, type StudioStore } from "@/studio/store";
import { decodeShare, shareCodeIn, type ShareResult } from "@/studio/share";

// While anything here is still loading, the loading screen (`StudioBoot`, drawn over this by `StudioClient`)
// is what is seen; a `BootMark` tells it which step is under way. The scene reports its own first frame.
const StudioScene = dynamic(() => import("./StudioScene"), { ssr: false, loading: () => <BootMark at="set" /> });

/**
 * Development only, for tools that cannot click the entry screen (the perf harness, the bake, the
 * picture test set): `?mood=noir|daylight` starts in that mood, and `?bake=1` starts without a
 * lightmap so one can be baked. Neither exists in a production build.
 */
function devParams(): { mood?: Mood; flat: boolean } {
  if (process.env.NODE_ENV !== "development") return { flat: false };
  const q = new URLSearchParams(window.location.search);
  const m = q.get("mood");
  return { mood: isMood(m) ? m : undefined, flat: q.get("bake") === "1" };
}

type Load = { mood: Mood; attempt: number; room?: RoomAssets; error?: string };
type Boot = { store: StudioStore; flat: boolean; shared: Extract<ShareResult, { ok: true }> | null };

/** Creates the store, opening a shared link at once when its room is already this session's. */
function makeBoot(share: ShareResult | null): Boot {
  const dev = devParams();
  const store: StudioStore = createStudioStore({ mood: dev.mood, sharedMood: share?.ok ? share.doc.mood : undefined });
  primeQuality(store.get().history.present.quality);
  if (share && !share.ok) store.shareFailed(share.error);
  const shared = share?.ok ? share : null;
  if (shared && store.get().mood) store.openShared(shared.doc, shared);
  return { store, flat: dev.flat, shared };
}

/** Takes the share code out of the address, so a reload does not open the link again. */
function clearShareFromAddress() {
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", pathname + search);
}

export default function StudioApp() {
  const [code] = useState(() => shareCodeIn(window.location.hash));
  const [boot, setBoot] = useState<Boot | null>(() => (code === null ? makeBoot(null) : null));
  useEffect(() => {
    if (code === null) return;
    let live = true;
    // decodeShare never throws; quality is replaced by this device's own when the setup is opened
    void decodeShare(code, "auto").then((r) => {
      if (!live) return;
      clearShareFromAddress();
      setBoot(makeBoot(r));
    });
    return () => {
      live = false;
    };
  }, [code]);
  // a link pasted into this tab's address bar while the studio is open: start again from it
  useEffect(() => {
    const onHash = () => {
      if (shareCodeIn(window.location.hash) !== null) window.location.reload();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  if (!boot) return <BootMark at="share" />;
  return <Studio boot={boot} />;
}

function Studio({ boot }: { boot: Boot }) {
  const { store } = boot;
  const st = useStudio(store);
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load | null>(null);

  // warm the studio's code while the entry screen is up; the room itself waits for the choice
  useEffect(() => {
    void import("./StudioScene");
  }, []);

  const mood = st.mood;
  useEffect(() => {
    if (!mood) return;
    let live = true;
    loadRoom(mood, boot.flat).then(
      (room) => live && setLoad({ mood, attempt, room }),
      () => live && setLoad({ mood, attempt, error: `The ${MOOD_SPECS[mood].label} room could not be loaded. Check your connection and try again.` }),
    );
    return () => {
      live = false;
    };
  }, [mood, attempt, boot.flat]);

  const current = load && load.mood === mood && load.attempt === attempt ? load : null;
  if (mood && current?.room) {
    return (
      <>
        <BootMark at="set" mood={mood} />
        <StudioScene store={store} room={current.room} />
      </>
    );
  }

  // A mood is known and its room is on the way (remembered, just chosen, or being tried again): the loading screen.
  if (mood && !current?.error) return <BootMark at="room" mood={mood} />;

  return (
    <>
      <BootMark at="entry" />
      <MoodEntry
        current={st.history.present.mood}
        changing={st.changingMood}
        fixed={mood}
        error={current?.error ?? null}
        shared={boot.shared && !mood ? boot.shared.doc.mood : null}
        onChoose={(m) => {
          if (mood) {
            setAttempt((a) => a + 1);
            return;
          }
          store.chooseMood(m);
          if (boot.shared) store.openShared(boot.shared.doc, boot.shared);
        }}
        onRetry={() => setAttempt((a) => a + 1)}
      />
    </>
  );
}
