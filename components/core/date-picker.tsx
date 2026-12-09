"use client";

import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, ChevronsLeftIcon, ChevronsRightIcon } from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDate, todayIstIso } from "@/lib/core/time";
import { cn } from "@/lib/utils";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`; // m is 0-based

export function parse(v: string): { y: number; m: number; d: number } | null {
  const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return r ? { y: Number(r[1]), m: Number(r[2]) - 1, d: Number(r[3]) } : null;
}

/** 42 cells (6 weeks, Monday first) for the month, including the greyed days around it. */
export function grid(y: number, m: number) {
  const offset = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7; // Monday = 0
  const cells: { date: string; day: number; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(Date.UTC(y, m, 1 - offset + i));
    cells.push({
      date: iso(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()),
      day: dt.getUTCDate(),
      inMonth: dt.getUTCMonth() === m,
    });
  }
  return cells;
}

export const navBtn =
  "grid size-8 place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50";

/** Click the field, pick a day from a month grid. Value is "YYYY-MM-DD" or "" when not set. */
export function DatePicker({
  value,
  onChange,
  id,
  placeholder = "Pick a date",
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  id?: string;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const today = todayIstIso();
  const sel = parse(value);
  const t = parse(today)!;
  const [view, setView] = useState<{ y: number; m: number }>({ y: (sel ?? t).y, m: (sel ?? t).m });

  const shift = (months: number) =>
    setView((v) => {
      const idx = v.y * 12 + v.m + months;
      return { y: Math.floor(idx / 12), m: ((idx % 12) + 12) % 12 };
    });

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        // Always open on the chosen month (or this month when nothing is chosen).
        if (o) setView({ y: (sel ?? t).y, m: (sel ?? t).m });
        setOpen(o);
      }}
    >
      <PopoverTrigger
        id={id}
        aria-label={ariaLabel}
        className={cn(
          "flex h-9 w-full items-center justify-between rounded-lg border bg-transparent px-3 text-left text-sm outline-none transition-colors",
          "hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
          !sel && "text-muted-foreground",
        )}
      >
        <span className="tabular-nums">{sel ? formatDate(value) : placeholder}</span>
        <CalendarIcon className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-72 gap-2 p-3" align="start">
        <div className="flex items-center justify-between">
          <div className="flex">
            <button type="button" className={navBtn} aria-label="Previous year" onClick={() => shift(-12)}>
              <ChevronsLeftIcon className="size-4" />
            </button>
            <button type="button" className={navBtn} aria-label="Previous month" onClick={() => shift(-1)}>
              <ChevronLeftIcon className="size-4" />
            </button>
          </div>
          <div className="text-sm font-semibold" aria-live="polite">
            {MONTHS[view.m]} {view.y}
          </div>
          <div className="flex">
            <button type="button" className={navBtn} aria-label="Next month" onClick={() => shift(1)}>
              <ChevronRightIcon className="size-4" />
            </button>
            <button type="button" className={navBtn} aria-label="Next year" onClick={() => shift(12)}>
              <ChevronsRightIcon className="size-4" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 text-center text-xs text-muted-foreground">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-0.5" role="grid" aria-label={`${MONTHS[view.m]} ${view.y}`}>
          {grid(view.y, view.m).map((c) => {
            const active = c.date === value;
            return (
              <button
                key={c.date}
                type="button"
                aria-pressed={active}
                aria-label={formatDate(c.date)}
                onClick={() => {
                  onChange(c.date);
                  setOpen(false);
                }}
                className={cn(
                  "grid h-9 place-items-center rounded-md text-sm tabular-nums outline-none transition-colors",
                  "focus-visible:ring-2 focus-visible:ring-ring/50",
                  active
                    ? "bg-primary font-semibold text-primary-foreground"
                    : cn("hover:bg-muted", c.inMonth ? "text-foreground" : "text-muted-foreground/50"),
                  !active && c.date === today && "font-semibold ring-1 ring-primary/60",
                )}
              >
                {c.day}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between border-t pt-2 text-sm">
          <button
            type="button"
            className="rounded px-1 text-muted-foreground hover:text-foreground"
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
          >
            Clear
          </button>
          <button
            type="button"
            className="rounded px-1 font-medium hover:underline"
            onClick={() => {
              onChange(today);
              setOpen(false);
            }}
          >
            Today
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
