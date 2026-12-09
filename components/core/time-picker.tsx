"use client";

import { ClockIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);
const pad = (n: number) => String(n).padStart(2, "0");

/** "14:30" -> { hour: 2, minute: 30, pm: true } (12-hour clock); empty -> null. */
function parts(value: string) {
  const m = /^(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const h24 = Number(m[1]);
  return { hour: h24 % 12 === 0 ? 12 : h24 % 12, minute: Number(m[2]), pm: h24 >= 12 };
}

/** Back to the 24-hour "HH:mm" string the rest of the app stores. */
function join(hour: number, minute: number, pm: boolean) {
  return `${pad((hour % 12) + (pm ? 12 : 0))}:${pad(minute)}`;
}

export function formatTime12(value: string): string {
  const p = parts(value);
  return p ? `${p.hour}:${pad(p.minute)} ${p.pm ? "PM" : "AM"}` : "";
}

/** One scrolling column. The selected row is kept in view and styled with the app's own colours. */
function Column({
  label,
  items,
  selected,
  onPick,
}: {
  label: string;
  items: { key: number; text: string }[];
  selected: number | null;
  onPick: (key: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Centre the selected row when the picker opens (and when a choice is made elsewhere).
    const el = ref.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el && ref.current) ref.current.scrollTop = el.offsetTop - ref.current.clientHeight / 2 + el.clientHeight / 2;
  }, [selected]);
  return (
    <div
      ref={ref}
      role="listbox"
      aria-label={label}
      className="h-56 flex-1 overflow-y-auto scroll-smooth px-1 py-1 [scrollbar-width:thin]"
    >
      {items.map((it) => {
        const active = it.key === selected;
        return (
          <button
            key={it.key}
            type="button"
            role="option"
            aria-selected={active}
            onClick={() => onPick(it.key)}
            className={cn(
              "flex h-9 w-full items-center justify-center rounded-md text-sm tabular-nums outline-none transition-colors",
              "focus-visible:ring-2 focus-visible:ring-ring/50",
              active ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {it.text}
          </button>
        );
      })}
    </div>
  );
}

/** Click the field, pick hour, minute and AM/PM from lists. Value is "HH:mm" (24-hour) or "" when not set. */
export function TimePicker({
  value,
  onChange,
  disabled,
  ariaLabel = "Reset time",
  placeholder = "Pick a time",
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const p = parts(value);
  const hour = p?.hour ?? 12;
  const minute = p?.minute ?? 0;
  const pm = p?.pm ?? false;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        aria-label={ariaLabel}
        className={cn(
          "flex h-9 w-full items-center justify-between rounded-lg border bg-transparent px-3 text-left text-sm outline-none transition-colors",
          "hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
          !p && "text-muted-foreground",
        )}
      >
        <span className="tabular-nums">{p ? formatTime12(value) : placeholder}</span>
        <ClockIcon className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-60 gap-2 p-2" align="start">
        <div className="flex divide-x rounded-lg border">
          <Column
            label="Hour"
            items={HOURS.map((h) => ({ key: h, text: pad(h) }))}
            selected={p ? hour : null}
            onPick={(h) => onChange(join(h, minute, pm))}
          />
          <Column
            label="Minute"
            items={MINUTES.map((m) => ({ key: m, text: pad(m) }))}
            selected={p ? minute : null}
            onPick={(m) => onChange(join(hour, m, pm))}
          />
          <Column
            label="AM or PM"
            items={[
              { key: 0, text: "AM" },
              { key: 1, text: "PM" },
            ]}
            selected={p ? (pm ? 1 : 0) : null}
            onPick={(k) => onChange(join(hour, minute, k === 1))}
          />
        </div>
        <div className="flex items-center justify-between px-1">
          <span className="text-sm font-medium tabular-nums">{p ? formatTime12(value) : "Not set"}</span>
          <Button type="button" size="sm" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
