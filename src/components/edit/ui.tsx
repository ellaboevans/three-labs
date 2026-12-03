"use client";

/**
 * The video editor's controls (ADR-015 "shadcn/ui in the editor"): presets over the app's shadcn/ui
 * components (`src/components/ui`), so every panel looks and behaves the same and nothing is built
 * twice.
 *
 * From shadcn/ui: Button, Tooltip, Kbd, ToggleGroup (segmented choices), Tabs, Select, Slider, Input,
 * Card, Spinner. The page itself uses Popover, DropdownMenu, ContextMenu, Dialog, ScrollArea,
 * Separator, Progress, Skeleton and Sonner (toasts) directly.
 *
 * Built here, because shadcn/ui has no such thing: a number field that can be scrubbed by dragging
 * its label (over Input), the property row that joins label, slider and number, colour swatches, and
 * the splitter between panels (sized in pixels, read strictly from this device's storage).
 *
 * Colours: shadcn/ui's tokens and the `--ed-…` variables, both set on the editor's root (`theme.ts`).
 * The editor has no stylesheet of its own.
 */
import { useRef, useState, type ComponentProps, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactElement, type ReactNode } from "react";
import { Button as UIButton } from "@/components/ui/button";
import { Card as UICard, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Kbd as UIKbd } from "@/components/ui/kbd";
import { Select as UISelect, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Spinner as UISpinner } from "@/components/ui/spinner";
import { Tabs as UITabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Icon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export const cx = cn;
/** Numbers: Geist Mono, every digit the same width. */
export const mono = "font-mono tabular-nums";
/** What comes in softly: a panel's content, an overlay. Still under "reduce motion". */
export const fadeIn = "animate-in fade-in-0 duration-200 motion-reduce:animate-none";

/* ---------- tooltips ---------- */

/**
 * A tooltip on its child (shadcn/ui Tooltip): what it does, and its key. It floats above the page
 * in its own layer and never takes room in the layout.
 */
export function Tip({ text, kbd, side, children }: { text?: string | null; kbd?: string; side?: "top" | "bottom" | "left" | "right"; children: ReactElement }) {
  if (!text) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} sideOffset={6} className="px-2.5 py-1.5 text-[11.5px]" data-tooltip>
        {text}
        {kbd ? <UIKbd>{kbd}</UIKbd> : null}
      </TooltipContent>
    </Tooltip>
  );
}

/* ---------- buttons (shadcn/ui Button) ---------- */

type ButtonProps = Omit<ComponentProps<typeof UIButton>, "title" | "variant" | "size"> & {
  icon?: Icon;
  /** What it does, for the tooltip and for screen readers. */
  tip?: string;
  /** Its key, shown in the tooltip. */
  kbd?: string;
  active?: boolean;
};

const quiet = "text-muted-foreground hover:bg-accent hover:text-foreground dark:hover:bg-accent";
const on = "bg-[var(--ed-accent-soft)] text-[var(--ed-accent-hi)] hover:bg-[var(--ed-accent-soft)] hover:text-[var(--ed-accent-hi)] dark:hover:bg-[var(--ed-accent-soft)]";

/** A square button with an icon alone: 32 px, or 28 px when `small`. */
export function IconButton({ icon: I, tip, kbd, active, className, small, ...rest }: ButtonProps & { small?: boolean }) {
  return (
    <Tip text={tip} kbd={kbd}>
      <UIButton type="button" variant="ghost" size={small ? "icon-sm" : "icon"} aria-label={rest["aria-label"] ?? tip} aria-pressed={active} {...rest} className={cn(quiet, active && on, className)}>
        {I ? <I weight={active ? "fill" : "regular"} aria-hidden="true" /> : null}
      </UIButton>
    </Tip>
  );
}

/** A quiet button with an icon and a word or two, for toolbars. */
export function ToolButton({ icon: I, tip, kbd, active, className, children, ...rest }: ButtonProps) {
  return (
    <Tip text={tip} kbd={kbd}>
      <UIButton type="button" variant="ghost" aria-pressed={active} {...rest} className={cn("text-[12.5px]", quiet, active && on, className)}>
        {I ? <I data-icon="inline-start" aria-hidden="true" /> : null}
        {children}
      </UIButton>
    </Tip>
  );
}

/** A soft filled button, for actions inside panels. */
export function Button({ icon: I, tip, kbd, active, className, children, ...rest }: ButtonProps) {
  return (
    <Tip text={tip} kbd={kbd}>
      <UIButton type="button" variant="secondary" aria-pressed={active} {...rest} className={cn("text-[12.5px]", active && on, className)}>
        {I ? <I data-icon="inline-start" aria-hidden="true" /> : null}
        {children}
      </UIButton>
    </Tip>
  );
}

/** The one strong button on a surface (Export): white, as the brightest thing on the page. */
export function PrimaryButton({ icon: I, tip, kbd, className, children, ...rest }: ButtonProps) {
  return (
    <Tip text={tip} kbd={kbd}>
      <UIButton type="button" variant="default" {...rest} className={cn("px-3.5 text-[12.5px] font-semibold", className)}>
        {I ? <I weight="bold" data-icon="inline-start" aria-hidden="true" /> : null}
        {children}
      </UIButton>
    </Tip>
  );
}

/* ---------- choices ---------- */

export interface Choice<T extends string | number> {
  value: T;
  label: ReactNode;
  tip?: string;
  icon?: Icon;
}

/** A row of joined choices in a pill, one of which is chosen (shadcn/ui ToggleGroup). */
export function Segmented<T extends string | number>({ value, options, onChange, label, className }: { value: T | null; options: readonly Choice<T>[]; onChange: (v: T) => void; label: string; className?: string }) {
  return (
    <ToggleGroup
      type="single"
      size="sm"
      spacing={0.5}
      aria-label={label}
      value={value === null ? "" : String(value)}
      // a click on the chosen one leaves it chosen
      onValueChange={(v) => {
        const o = options.find((x) => String(x.value) === v);
        if (o) onChange(o.value);
      }}
      className={cn("h-8 w-full rounded-[9px] bg-background p-[3px]", className)}
    >
      {options.map((o) => {
        const I = o.icon;
        return (
          <ToggleGroupItem
            key={String(o.value)}
            value={String(o.value)}
            className="h-full min-w-0 flex-1 rounded-[6px] p-0 text-[12px] font-normal text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-secondary data-[state=on]:font-medium data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,0.5),inset_0_0_0_1px_rgba(255,255,255,0.06)] data-[state=on]:hover:bg-secondary data-[state=on]:hover:text-foreground"
          >
            {/* the tooltip is on what is inside: on the item itself, its open/closed state would overwrite the item's on/off state */}
            <Tip text={o.tip}>
              <span className="flex h-full w-full min-w-0 items-center justify-center gap-1 px-2">
                {I ? <I aria-hidden="true" /> : null}
                <span className="truncate">{o.label}</span>
              </span>
            </Tip>
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}

/** Underlined tabs across the top of a panel (shadcn/ui Tabs, the "line" kind). */
export function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <UITabs value={value} onValueChange={(v) => onChange(v as T)} className="shrink-0 gap-0">
      <TabsList variant="line" aria-label={label} className="h-10 w-full justify-start gap-4 border-b border-border px-3 group-data-horizontal/tabs:h-10">
        {options.map((o) => (
          <TabsTrigger
            key={o.value}
            value={o.value}
            data-inspector-tab={o.value}
            className="h-full flex-none px-0 text-[12.5px] font-normal text-muted-foreground after:bottom-[-1px] after:bg-[var(--ed-accent)] hover:bg-transparent hover:text-foreground data-active:font-medium data-active:text-foreground data-active:shadow-none data-active:hover:bg-transparent data-active:hover:text-foreground dark:text-muted-foreground group-data-horizontal/tabs:after:bottom-[-1px]"
          >
            {o.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </UITabs>
  );
}

/** A select (shadcn/ui Select). */
export function Select<T extends string | number>({ value, options, onChange, label, disabled, className, ...data }: { value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void; label: string; disabled?: boolean; className?: string } & Record<`data-${string}`, unknown>) {
  return (
    <UISelect
      value={String(value)}
      disabled={disabled}
      onValueChange={(v) => {
        const o = options.find((x) => String(x.value) === v);
        if (o) onChange(o.value);
      }}
    >
      <SelectTrigger aria-label={label} {...data} className={cn("h-8 w-full border-transparent bg-secondary text-[12.5px] hover:bg-accent dark:bg-secondary dark:hover:bg-accent", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {options.map((o) => (
          <SelectItem key={String(o.value)} value={String(o.value)} className="text-[12.5px]">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </UISelect>
  );
}

/** Colour swatches, one chosen. */
export function Swatches<T extends string>({ value, options, hex, onChange, label }: { value: T; options: readonly T[]; hex: Record<T, string>; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      {options.map((c) => (
        <Tip key={c} text={c[0].toUpperCase() + c.slice(1)}>
          <button
            type="button"
            aria-label={c}
            aria-pressed={value === c}
            onClick={() => onChange(c)}
            className={cn("size-6 rounded-full outline-none transition-[box-shadow,transform] duration-150 hover:scale-110 focus-visible:ring-3 focus-visible:ring-ring", value === c ? "shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--ed-accent)]" : "shadow-[inset_0_0_0_1px_rgba(255,255,255,0.2)]")}
            style={{ background: hex[c] }}
          />
        </Tip>
      ))}
    </div>
  );
}

/* ---------- numbers ---------- */

const clampTo = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const roundTo = (v: number, step: number) => Math.round(v / step) * step;

export interface NumberSpec {
  min: number;
  max: number;
  step: number;
  /** Places after the point, as shown. */
  decimals?: number;
  /** After the number: "%", "°", " s", "×". */
  unit?: string;
}

/**
 * A number that can be typed (Enter or leaving the field sets it, Escape puts it back), or stepped
 * with ↑ and ↓ (Shift for ten steps). Over shadcn/ui Input.
 */
export function NumberField({ value, spec, onChange, label, disabled, className, field }: { value: number; spec: NumberSpec; onChange: (v: number) => void; label: string; disabled?: boolean; className?: string; field?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = `${value.toFixed(spec.decimals ?? 0)}${spec.unit ?? ""}`;
  const commit = () => {
    if (draft === null) return;
    const v = parseFloat(draft.replace(",", "."));
    setDraft(null);
    if (Number.isFinite(v)) onChange(clampTo(v, spec.min, spec.max));
  };
  const onKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      commit();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      setDraft(null);
      e.currentTarget.blur();
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const n = (e.key === "ArrowUp" ? 1 : -1) * spec.step * (e.shiftKey ? 10 : 1);
      setDraft(null);
      onChange(clampTo(roundTo(value + n, spec.step), spec.min, spec.max));
    }
  };
  return (
    <Input
      type="text"
      inputMode="decimal"
      aria-label={label}
      disabled={disabled}
      value={draft ?? shown}
      onFocus={(e) => {
        setDraft(value.toFixed(spec.decimals ?? 0));
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={onKey}
      data-number={field}
      className={cn(mono, "h-7 w-[72px] shrink-0 rounded-[7px] border-transparent bg-background px-2 py-0 text-right text-[12px] md:text-[12px] dark:bg-background", className)}
    />
  );
}

/** Pointer handlers that scrub a number by dragging sideways: one step per 2 px, Shift ten, Alt a tenth. */
export function useScrub(value: number, spec: NumberSpec, onChange: (v: number) => void, disabled?: boolean) {
  const from = useRef<{ x: number; v: number; moved: boolean } | null>(null);
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (disabled || e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      from.current = { x: e.clientX, v: value, moved: false };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const f = from.current;
      if (!f) return;
      const dx = e.clientX - f.x;
      if (!f.moved && Math.abs(dx) < 2) return;
      f.moved = true;
      const k = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
      const next = clampTo(roundTo(f.v + (dx / 2) * spec.step * k, spec.step * (e.altKey ? 0.1 : 1)), spec.min, spec.max);
      if (next !== value) onChange(next);
    },
    onPointerUp: () => {
      from.current = null;
    },
    onPointerCancel: () => {
      from.current = null;
    },
  };
}

/** A slim slider, filled to its value (shadcn/ui Slider, its small size). */
export function Range({ value, min, max, step, onChange, label, disabled, field, className }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string; disabled?: boolean; field?: string; className?: string }) {
  return <Slider size="sm" value={[clampTo(value, min, max)]} min={min} max={max} step={step} disabled={disabled} aria-label={label} onValueChange={([v]) => onChange(v)} data-field={field} className={className} />;
}

/**
 * One property: its name (drag it to scrub), a slim slider when it has a range worth sliding, and
 * the number. `field` names the slider (or the number when there is none) for checks.
 */
export function PropRow({ label, value, spec, onChange, slider = true, disabled, field, hint }: { label: string; value: number; spec: NumberSpec; onChange: (v: number) => void; slider?: boolean; disabled?: boolean; field?: string; hint?: string }) {
  const scrub = useScrub(value, spec, onChange, disabled);
  return (
    <div className={cn("grid h-8 grid-cols-[84px_1fr_auto] items-center gap-3", disabled && "opacity-45")}>
      <Tip text={hint} side="left">
        <span {...scrub} className={cn("truncate text-[12.5px] leading-none text-muted-foreground select-none", !disabled && "cursor-ew-resize transition-colors hover:text-foreground")}>
          {label}
        </span>
      </Tip>
      {slider ? <Range value={value} min={spec.min} max={spec.max} step={spec.step} onChange={onChange} label={label} disabled={disabled} field={field} /> : <span />}
      <NumberField value={value} spec={spec} onChange={onChange} label={label} disabled={disabled} field={slider ? undefined : field} />
    </div>
  );
}

/** A text box (shadcn/ui Input). */
export function TextInput({ className, ...props }: ComponentProps<typeof Input>) {
  return <Input {...props} className={cn("h-9 rounded-[9px] border-transparent bg-background px-3 text-[13px] md:text-[13px] dark:bg-background", className)} />;
}

/* ---------- panels and groups ---------- */

/** A panel's title row: a name on the left and its actions on the right. Always 48 px tall. */
export function PanelHeader({ title, icon: I, children, className, sub }: { title: ReactNode; icon?: Icon; children?: ReactNode; className?: string; sub?: ReactNode }) {
  return (
    <div className={cn("flex h-12 shrink-0 items-center gap-2.5 px-3", className)}>
      {I ? (
        <span className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-secondary text-muted-foreground">
          <I size={16} aria-hidden="true" />
        </span>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <h2 className="truncate text-[13.5px] leading-4 font-semibold tracking-[-0.01em] text-foreground">{title}</h2>
        {sub ? <p className="truncate text-[11.5px] leading-[14px] text-[var(--ed-text-3)]">{sub}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** A group of properties in a soft card, with a small heading (shadcn/ui Card). */
export function Card({ title, children, action, className }: { title?: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <UICard size="sm" className={cn("gap-2 rounded-[12px] shadow-none ring-0", className)}>
      {title || action ? (
        <CardHeader className="min-h-7 items-center gap-0">
          <CardTitle className="text-[12px] leading-[18px] font-medium text-muted-foreground group-data-[size=sm]/card:text-[12px]">{title}</CardTitle>
          {action ? <CardAction className="row-span-1 self-center">{action}</CardAction> : null}
        </CardHeader>
      ) : null}
      <CardContent className="flex flex-col gap-1">{children}</CardContent>
    </UICard>
  );
}

/** A quiet line of explanation. */
export function Hint({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-[11.5px] leading-4 text-[var(--ed-text-3)]", className)}>{children}</p>;
}

/** A small heading above a group of tiles. */
export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("text-[12px] leading-[18px] font-medium text-muted-foreground", className)}>{children}</span>;
}

/** A spinning ring, for work in hand (shadcn/ui Spinner). */
export function Spinner({ className }: { className?: string }) {
  return <UISpinner className={cn("motion-reduce:animate-none", className)} />;
}

/** A key, as it is written in shortcut lists (shadcn/ui Kbd). */
export function Kbd({ children }: { children: ReactNode }) {
  return <UIKbd className={cn(mono, "h-[22px] min-w-[22px] rounded-[6px] bg-secondary px-1.5 text-[11px]")}>{children}</UIKbd>;
}

/**
 * The gutter between two panels, which can be dragged (or moved with the arrow keys) to size them.
 * Invisible until it is hovered. `onDelta` gets the pixels moved since the last call.
 */
export function Splitter({ axis, label, onDelta }: { axis: "x" | "y"; label: string; onDelta: (d: number) => void }) {
  const last = useRef<number | null>(null);
  const [active, setActive] = useState(false);
  return (
    <div
      role="separator"
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={label}
      tabIndex={0}
      className={cn("group relative shrink-0 outline-none", axis === "x" ? "w-2 cursor-col-resize" : "h-2 cursor-row-resize")}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        last.current = axis === "x" ? e.clientX : e.clientY;
        setActive(true);
      }}
      onPointerMove={(e) => {
        if (last.current === null) return;
        const p = axis === "x" ? e.clientX : e.clientY;
        if (p !== last.current) onDelta(p - last.current);
        last.current = p;
      }}
      onPointerUp={() => {
        last.current = null;
        setActive(false);
      }}
      onPointerCancel={() => {
        last.current = null;
        setActive(false);
      }}
      onKeyDown={(e) => {
        const d = { ArrowLeft: -16, ArrowUp: -16, ArrowRight: 16, ArrowDown: 16 }[e.key];
        if (d === undefined || (axis === "x") !== (e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
        e.preventDefault();
        onDelta(d);
      }}
      data-splitter={axis}
    >
      <span
        className={cn(
          "absolute rounded-full transition-[background-color,opacity] duration-150",
          axis === "x" ? "inset-y-6 left-[3px] w-[2px]" : "inset-x-6 top-[3px] h-[2px]",
          active ? "bg-[var(--ed-accent)]" : "bg-[var(--ed-line-3)] opacity-0 group-hover:opacity-100 group-focus-visible:bg-[var(--ed-accent)] group-focus-visible:opacity-100",
        )}
      />
    </div>
  );
}
