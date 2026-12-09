"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAction } from "@/lib/tracker/use-board";
import { api } from "@/lib/core/client";
import type { SettingsRow } from "@/lib/tracker/types";

type Threshold = Exclude<keyof SettingsRow, "id">;

const FIELDS: { key: Threshold; label: string; help: string; suffix: string; min: number; max: number }[] = [
  {
    key: "renewal_warn_days",
    label: "Renewal warning",
    help: "A plan turns orange (Due soon) when it renews within this many days.",
    suffix: "days before",
    min: 0,
    max: 90,
  },
  {
    key: "exhausted_pct",
    label: "Exhausted at",
    help: "An account counts as Exhausted (no longer free) at this much of its weekly limit.",
    suffix: "% used",
    min: 0,
    max: 100,
  },
  {
    key: "near_limit_pct",
    label: "Near limit at",
    help: "Shows a ⚠ on the account: the person will need a new account soon.",
    suffix: "% used",
    min: 0,
    max: 100,
  },
  {
    key: "unused_window_hours",
    label: "Unused capacity: resets within",
    help: "Shows a ⚠ when the weekly limit resets within this many hours and most of it is unused…",
    suffix: "hours",
    min: 1,
    max: 168,
  },
  {
    key: "unused_max_pct",
    label: "Unused capacity: used less than",
    help: "…meaning this little has been used, so capacity is about to be wasted. Put someone on it.",
    suffix: "% used",
    min: 0,
    max: 100,
  },
  {
    key: "stale_days",
    label: "Usage is stale after",
    help: "Shows a ⚠ when nobody has updated the usage number for this many days.",
    suffix: "days",
    min: 1,
    max: 60,
  },
  {
    key: "auto_stale_hours",
    label: "No Claude Code report after",
    help: "Shows a ⚠ on a Claude account that reports its usage automatically, has someone on it, and hasn't reported for this many hours.",
    suffix: "hours",
    min: 1,
    max: 168,
  },
  {
    key: "auto_assign_hours",
    label: "Auto-assign from Claude Code",
    help: "Whoever's Claude Code reports a Claude account is put on it. Someone comes off after this many hours without a report from them on it (they stopped, or moved to another account), but never while the account is exhausted, and the clock restarts at each reset. People who haven't set up auto usage are never changed. 0 turns this off.",
    suffix: "hours",
    min: 0,
    max: 720,
  },
];

export function SettingsTab() {
  const q = useQuery({ queryKey: ["admin", "settings"], queryFn: () => api<SettingsRow>("/api/tracker/settings") });
  if (q.isPending) return <p className="text-sm text-muted-foreground">Loading settings…</p>;
  if (q.isError) return <p className="text-sm text-destructive">{q.error.message}</p>;
  return <SettingsForm settings={q.data} />;
}

function SettingsForm({ settings }: { settings: SettingsRow }) {
  const [values, setValues] = useState<Record<Threshold, string>>(
    () => Object.fromEntries(FIELDS.map((f) => [f.key, String(settings[f.key])])) as Record<Threshold, string>,
  );
  const [error, setError] = useState<string | null>(null);
  const save = useAction((body: Record<string, number>) => api("/api/tracker/settings", { method: "PATCH", body }), {
    success: "Settings saved — they apply to everyone",
    invalidate: [["admin", "settings"]],
  });
  const dirty = FIELDS.some((f) => values[f.key] !== String(settings[f.key]));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const body: Record<string, number> = {};
    for (const f of FIELDS) {
      const n = Number(values[f.key]);
      if (values[f.key].trim() === "" || !Number.isInteger(n) || n < f.min || n > f.max) {
        return setError(`${f.label}: enter a whole number from ${f.min} to ${f.max}`);
      }
      body[f.key] = n;
    }
    save.mutate(body);
  };

  return (
    <form onSubmit={submit} noValidate className="grid max-w-2xl gap-5">
      <p className="text-sm text-muted-foreground">
        These numbers decide when the tool colours a row or shows a ⚠. Changes apply to everyone straight away.
      </p>
      {FIELDS.map((f) => (
        <div key={f.key} className="grid gap-1.5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
          <div>
            <Label htmlFor={`set-${f.key}`} className="text-sm font-medium">
              {f.label}
            </Label>
            <p className="text-xs text-muted-foreground">{f.help}</p>
          </div>
          <div className="flex items-center gap-2">
            <Input
              id={`set-${f.key}`}
              type="number"
              inputMode="numeric"
              min={f.min}
              max={f.max}
              value={values[f.key]}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              className="w-24 text-right tabular-nums"
            />
            <span className="w-24 text-xs text-muted-foreground">{f.suffix}</span>
          </div>
        </div>
      ))}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending || !dirty}>
          {save.isPending ? "Saving…" : "Save settings"}
        </Button>
        {dirty && (
          <Button
            type="button"
            variant="ghost"
            onClick={() =>
              setValues(Object.fromEntries(FIELDS.map((f) => [f.key, String(settings[f.key])])) as Record<Threshold, string>)
            }
          >
            Reset
          </Button>
        )}
      </div>
    </form>
  );
}
