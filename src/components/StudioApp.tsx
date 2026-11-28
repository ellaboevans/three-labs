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
 */
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { MoodEntry } from "./MoodEntry";
import { isMood, MOOD_SPECS, type Mood } from "@/studio/mood";
import { primeQuality } from "@/studio/qualityRuntime";
import { loadRoom, type RoomAssets } from "@/studio/roomLight";
import { createStudioStore, useStudio, type StudioStore } from "@/studio/store";

const Splash = ({ text }: { text: string }) => <div className="grid h-screen place-items-center bg-neutral-950 text-white/50">{text}</div>;

const StudioScene = dynamic(() => import("./StudioScene"), { ssr: false, loading: () => <Splash text="Setting up the studio…" /> });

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

export default function StudioApp() {
  const [boot] = useState(() => {
    const dev = devParams();
    const store: StudioStore = createStudioStore({ mood: dev.mood });
    primeQuality(store.get().history.present.quality);
    return { store, flat: dev.flat };
  });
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
  if (mood && current?.room) return <StudioScene store={store} room={current.room} />;

  // Straight in (a remembered mood, no error): a plain splash, not the entry screen.
  const cameIn = st.last.cmd?.type === "setMood";
  if (mood && !cameIn && !current?.error) return <Splash text={`Loading the ${MOOD_SPECS[mood].label} room…`} />;

  return (
    <MoodEntry
      current={st.history.present.mood}
      changing={st.changingMood}
      loading={mood && !current?.error ? mood : null}
      fixed={mood}
      error={current?.error ?? null}
      onChoose={(m) => (mood ? setAttempt((a) => a + 1) : store.chooseMood(m))}
      onRetry={() => setAttempt((a) => a + 1)}
    />
  );
}
