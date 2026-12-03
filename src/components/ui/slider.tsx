"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Slider as SliderPrimitive } from "radix-ui"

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
  /** `sm`: a thin track and a small thumb, for dense panels (the video editor). */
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
        className="relative grow overflow-hidden rounded-full bg-muted data-horizontal:h-2 data-horizontal:w-full ring-1 ring-inset ring-white/25 data-vertical:h-full data-vertical:w-1 group-data-[size=sm]/slider:data-horizontal:h-[3px] group-data-[size=sm]/slider:bg-foreground/15 group-data-[size=sm]/slider:ring-0"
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
          className="relative block size-5 shrink-0 rounded-full border-2 border-[oklch(0.145_0_0)] bg-white shadow-[0_0_0_1.5px_rgba(255,255,255,0.9),0_2px_6px_rgba(0,0,0,0.6)] ring-ring/50 transition-[color,box-shadow] select-none after:absolute after:-inset-2 hover:ring-4 focus-visible:ring-4 focus-visible:outline-hidden active:ring-3 disabled:pointer-events-none disabled:opacity-50 group-data-[size=sm]/slider:size-3 group-data-[size=sm]/slider:border-0 group-data-[size=sm]/slider:shadow-[0_1px_3px_rgba(0,0,0,0.6)] group-data-[size=sm]/slider:hover:ring-[3px] group-data-[size=sm]/slider:focus-visible:ring-[3px]"
        />
      ))}
    </SliderPrimitive.Root>
  )
}

export { Slider }
