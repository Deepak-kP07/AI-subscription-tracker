"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { useSetUsage } from "@/lib/tracker/use-board";
import type { DerivedAccount } from "@/lib/tracker/types";

const QUICK = [25, 50, 75, 100];

/**
 * PRD F3. Quick buttons save immediately, so an update is two taps:
 * tap the bar, tap a value.
 */
export function UsageEditor({ account, onDone }: { account: DerivedAccount; onDone: () => void }) {
  const [value, setValue] = useState(account.effectiveUsage);
  const setUsage = useSetUsage();

  const save = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    setUsage.mutate({ accountId: account.id, pct: clamped });
    onDone();
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="text-xs text-muted-foreground">
        Weekly usage for <span className="font-medium text-foreground">{account.email}</span> — read it off the{" "}
        {account.tool === "claude" ? "Claude" : "Cursor"} usage page.
      </div>
      <div className="grid grid-cols-4 gap-2">
        {QUICK.map((q) => (
          <Button key={q} variant={q === value ? "default" : "outline"} className="h-10" onClick={() => save(q)}>
            {q}%
          </Button>
        ))}
      </div>
      <div className="flex items-center gap-3 pt-1">
        <Slider
          value={[value]}
          min={0}
          max={100}
          step={5}
          onValueChange={(v) => setValue(Array.isArray(v) ? (v[0] ?? 0) : v)}
          aria-label="Usage percent"
          className="flex-1"
        />
        <Input
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          value={value}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (!Number.isNaN(n)) setValue(Math.max(0, Math.min(100, n)));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") save(value);
          }}
          className="h-9 w-20 text-right tabular-nums"
          aria-label="Usage percent number"
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={() => save(value)}>Save {value}%</Button>
      </div>
    </div>
  );
}
