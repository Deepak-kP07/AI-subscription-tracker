"use client";

import { GaugeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AutoUsageStatus } from "@/lib/tracker/types";

/** Should this person be nudged to set up automatic usage? On a Claude account now or before, and not connected yet. */
export const needsAutoUsage = (s: AutoUsageStatus | null | undefined): boolean => !!s && s.eligible && !s.connected;

/** Shown on the board until the person's Claude Code sends its first report; then it goes for good. */
export function AutoUsageBanner({ status, onSetUp }: { status: AutoUsageStatus | null; onSetUp: () => void }) {
  if (!needsAutoUsage(status)) return null;
  return (
    <section aria-label="Automatic usage" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-info/40 bg-info-soft p-3">
      <GaugeIcon className="size-5 shrink-0 text-info" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">Let Claude Code update your usage for you</p>
        <p className="text-muted-foreground">
          {status?.setUp
            ? "Almost there: restart Claude Code and type hi. This goes away once the first report arrives."
            : "One paste in Terminal, about a minute. No more moving the slider by hand."}
        </p>
      </div>
      <Button onClick={onSetUp}>{status?.setUp ? "Open setup" : "Set up"}</Button>
    </section>
  );
}
