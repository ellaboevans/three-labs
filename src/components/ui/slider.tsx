"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Slider as SliderPrimitive } from "radix-ui"

/**
 * shadcn/ui's slider (radix-nova), as the registry ships it: a thin track and a small round thumb. Owner's request,
 * 2026-12-03: the dock and the product dialog had drifted from it (a thick outlined track, a 20 px double-ringed thumb), so
 * the default is stock again. Two additions, both needed by the app and nothing to do with how it looks:
 *  - `aria-label`, `aria-labelledby` and `aria-valuetext` go on the thumb, where a screen reader looks for them (Radix
 *    puts props given to the root on the root);
 *  - `size="sm"`: the video editor's even thinner track, with the filled part coloured by `--slider-range`.
 */
function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
  "aria-valuetext": ariaValuetext,
  size = "default",
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & {
  size?: "default" | "sm"
}) {
  const _values = React.useMemo(
    () =>
      Array.isArray(value)
        ? value
        : Array.isArray(defaultValue)
          ? defaultValue
          : [min, max],
    [value, defaultValue, min, max]
  )

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      data-size={size}
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      className={cn(
        "group/slider relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-[size=sm]:h-4 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col",
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative grow overflow-hidden rounded-full bg-muted data-horizontal:h-1 data-horizontal:w-full data-vertical:h-full data-vertical:w-1 group-data-[size=sm]/slider:data-horizontal:h-[3px] group-data-[size=sm]/slider:bg-foreground/15"
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          className="absolute bg-primary select-none data-horizontal:h-full data-vertical:w-full group-data-[size=sm]/slider:bg-(--slider-range,var(--primary))"
        />
      </SliderPrimitive.Track>
      {Array.from({ length: _values.length }, (_, index) => (
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          key={index}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledby}
          aria-valuetext={ariaValuetext}
          className="relative block size-3 shrink-0 rounded-full border border-ring bg-white ring-ring/50 transition-[color,box-shadow] select-none after:absolute after:-inset-2 hover:ring-3 focus-visible:ring-3 focus-visible:outline-hidden active:ring-3 disabled:pointer-events-none disabled:opacity-50 group-data-[size=sm]/slider:border-0 group-data-[size=sm]/slider:shadow-[0_1px_3px_rgba(0,0,0,0.6)]"
        />
      ))}
    </SliderPrimitive.Root>
  )
}

export { Slider }
