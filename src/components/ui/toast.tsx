"use client";

/**
 * The app's toasts (ADR-017): Sileo (`sileo`, ASSETS.md), a pill that opens into a card. This is the
 * one file that imports it (tested), so the choices below are made once:
 *
 * - **Which variant says what** (`ToastTone`):
 *   `loading`  work in hand, a pill with a spinner, until it is dismissed;
 *   `success`  something was made or done;
 *   `info`     something to know, nothing wrong;
 *   `warning`  it was not done, and why (a limit, nothing selected, a file of the wrong kind);
 *   `error`    it failed; stays until dismissed;
 *   `action`   the toast is there for its button (Download, Cancel).
 * - **The icons are the app's own** (RULES 16a): Sileo's built-in ones are never drawn.
 * - **A title is a few words** (it is the pill, and is never wrapped); the rest is the detail, in the
 *   card under it. Sileo capitalises every word of a title; here it is left as written.
 * - **One toast per id.** Showing an id again changes that toast in place.
 *
 * Four things Sileo 0.1.6 does not do, and what is done about each:
 * - Its options have no `id` in their types, though it reads one (`merged.id ?? "sileo-default"`;
 *   without it every toast replaces the last). It is passed here, in one place; the package is pinned
 *   and a test checks the line is still there.
 * - A toast that never goes (`duration: null`) never opens by itself, so its detail would only show
 *   under the pointer. "stay" is a day instead, opened for the whole of it.
 * - A `loading` toast cannot open, so it cannot carry a button. Work that can be cancelled is an
 *   `action` toast with the spinner as its icon.
 * - It cannot be closed with a click (only dragged away). A toast that stays gets a "Dismiss" button
 *   unless it has a button of its own.
 *
 * And one thing it gets wrong: with "reduce motion" asked for it still moves. Its own rule for that
 * loses to its other rules, and its springs (Motion) never look. Here the transitions are switched
 * off and the springs skipped (`Toaster`), so a toast then appears, opens and goes without moving.
 */
import { useSyncExternalStore, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { sileo, Toaster as SileoToaster, type SileoOptions } from "sileo";
import { ArrowRightIcon, CheckIcon, InfoIcon, SpinnerIcon, WarningIcon, XIcon, type Icon } from "@/components/ui/icons";

export type ToastTone = "loading" | "success" | "info" | "warning" | "error" | "action";

export interface ToastSpec {
  /** One toast per id: showing it again changes it in place. */
  id: string;
  tone: ToastTone;
  /** A few words: the pill. */
  title: string;
  /** The card under the pill: a sentence, or anything drawn (it may update itself). */
  detail?: ReactNode;
  /** One button in the card. */
  action?: { label: string; onClick: () => void };
  /** How long it stays, in milliseconds; "stay" until it is dismissed. Loading always stays. */
  lasts?: number | "stay";
  /** How long the card stays open before closing to the pill (it opens again under the pointer). Its whole life, if not given. */
  openFor?: number;
  /** Another icon than the tone's. */
  icon?: Icon;
  /** The icon turns (work in hand). */
  spin?: boolean;
}

/** How long each kind stays when nothing is said: long enough to read its detail. */
export const TOAST_LASTS: Record<Exclude<ToastTone, "loading">, number | "stay"> = { success: 6000, info: 6000, warning: 9000, error: "stay", action: 12000 };
/** "Until dismissed", as a time Sileo will open the card for: a day. */
const STAY = 24 * 60 * 60 * 1000;
/** The card opens a moment after the pill arrives. */
const OPEN_AFTER = 150;

const ICON: Record<ToastTone, Icon> = { loading: SpinnerIcon, success: CheckIcon, info: InfoIcon, warning: WarningIcon, error: XIcon, action: ArrowRightIcon };

/** The words, as written (Sileo capitalises each one) and in the page's own type. */
const STYLES = {
  title: "normal-case! text-[13px]! leading-4! font-medium! tracking-normal!",
  description: "px-4! pt-3! pb-3.5! text-[12.5px]! leading-[18px]! text-(--toast-detail)! text-pretty!",
  button: "mt-2.5! h-7! px-3! text-[12px]! font-medium! no-underline!",
};

function options(s: ToastSpec): SileoOptions {
  const I = s.icon ?? ICON[s.tone];
  const turns = s.spin ?? s.tone === "loading";
  const stays = s.tone === "loading" || (s.lasts ?? TOAST_LASTS[s.tone]) === "stay";
  const lasts = s.tone === "loading" ? null : stays ? STAY : ((s.lasts ?? TOAST_LASTS[s.tone]) as number);
  const action = s.action ?? (stays && s.tone !== "loading" ? { label: "Dismiss", onClick: () => sileo.dismiss(s.id) } : undefined);
  const o: SileoOptions & { id: string } = {
    id: s.id,
    type: s.tone,
    title: s.title,
    description: s.detail,
    duration: lasts,
    icon: <I size={14} weight="bold" className={turns ? "animate-spin motion-reduce:animate-none" : undefined} aria-hidden="true" />,
    button: action ? { title: action.label, onClick: action.onClick } : undefined,
    // open a moment after it arrives, and stay open for `openFor` (or until it goes)
    autopilot: lasts === null ? false : { expand: OPEN_AFTER, collapse: Math.min(lasts, s.openFor ?? lasts) },
    styles: STYLES,
  };
  return o;
}

export const toast = {
  /** Show a toast, or change the one with this id. */
  show: (s: ToastSpec): void => void sileo.show(options(s)),
  dismiss: (id: string): void => sileo.dismiss(id),
  /** Take every toast away at once (leaving the page). */
  clear: (): void => sileo.clear(),
};

const REDUCE = "(prefers-reduced-motion: reduce)";
const watchReduce = (fn: () => void) => {
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener("change", fn);
  return () => mq.removeEventListener("change", fn);
};
/** Whether the person has asked their computer for less motion. */
const useReducedMotion = () =>
  useSyncExternalStore(
    watchReduce,
    () => window.matchMedia(REDUCE).matches,
    () => false,
  );

/**
 * With "reduce motion": no transitions, the title's blur-in over at once, and the title a toast had
 * before (kept for its blur-out) not drawn at all.
 */
const STILL = "contents motion-reduce:**:transition-none! motion-reduce:**:[animation-duration:0.01ms]! motion-reduce:[&_[data-sileo-header-inner][data-exiting=true]]:hidden!";

/**
 * Where the toasts are drawn: at the top, in the middle, opening downwards, `offset` pixels down
 * (under a top bar). `fill` is the toast's ground, a plain colour (it is an SVG fill). The tones'
 * colours are Sileo's `--sileo-state-*` variables and the detail's is `--toast-detail`, set by
 * whoever draws it (the editor: `edit/theme.ts`).
 */
export function Toaster({ offset = 0, fill }: { offset?: number; fill: string }) {
  const still = useReducedMotion();
  return (
    <div className={STILL} data-toasts>
      <MotionConfig skipAnimations={still}>
        <SileoToaster position="top-center" offset={{ top: offset }} options={{ fill, roundness: 16 }} />
      </MotionConfig>
    </div>
  );
}
