"use client";

/**
 * The studio's shared controls (owner's request, 2026-12-03: one look across the app). The dock's cards and the product
 * dialog ("Your product") use these same two, built on shadcn/ui's slider and toggle group, so a control looks and
 * behaves the same wherever it is.
 */
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Slider as UiSlider } from "./ui/slider";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";

/** A labelled slider: the shadcn/ui slider, with the name and the reading announced by screen readers. */
export function LabeledSlider({
  label, value, min, max, step, onChange, fmt,
}: {
  label: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; fmt?: (v: number) => string;
}) {
  const id = useId();
  const reading = fmt ? fmt(value) : value.toFixed(1);
  return (
    <div className="block text-[11px] text-white/60">
      <span className="flex justify-between">
        <span id={id}>{label}</span>
        <span className="font-mono tabular-nums text-white/80" aria-hidden="true">{reading}</span>
      </span>
      <UiSlider
        className="mt-2"
        min={min} max={max} step={step} value={[value]}
        onValueChange={(v) => onChange(v[0])}
        aria-labelledby={id}
        aria-valuetext={reading}
      />
    </div>
  );
}

/** One of a few named options, as a segmented row: the shadcn/ui toggle group (a choice that is not a tab). */
export function Segment<T extends string>({
  label, options, value, onPick, wrap = false, className,
}: {
  label?: string;
  options: readonly { key: T; label: ReactNode; title?: string }[];
  value: T | null;
  onPick: (v: T) => void;
  /** Loose, outlined buttons that wrap, instead of one filled track. */
  wrap?: boolean;
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      size="sm"
      variant={wrap ? "outline" : "default"}
      spacing={1}
      aria-label={label}
      value={value ?? ""}
      onValueChange={(v) => { if (v) onPick(v as T); }}
      className={cn(wrap ? "w-full flex-wrap" : "w-full rounded-xl bg-muted p-1 ring-1 ring-inset ring-white/30", className)}
    >
      {options.map((o) => (
        <ToggleGroupItem key={o.key} value={o.key} title={o.title} className={wrap ? "" : "flex-1"}>
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

