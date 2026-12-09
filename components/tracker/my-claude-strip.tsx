"use client";

import { TerminalIcon } from "lucide-react";
import { formatRelative } from "@/lib/core/time";
import { myLiveAccounts, sessionUsage } from "@/lib/tracker/compute";
import type { DerivedAccount } from "@/lib/tracker/types";
import { cn } from "@/lib/utils";

const tone = (pct: number) => (pct >= 80 ? "text-danger" : pct >= 50 ? "text-warning" : "text-foreground");

/**
 * "Your Claude now": the same line as Claude Code's status line, for each account this person's Claude Code
 * reported in the last 2 hours: "5h: 43% · Week: 37% · claude7@example.com". Nothing when none did.
 */
export function MyClaudeStrip({ accounts, meId, now }: { accounts: DerivedAccount[]; meId: string | null; now: Date }) {
  const live = myLiveAccounts(accounts, meId, now);
  if (live.length === 0) return null;
  return (
    <section aria-label="Your Claude now" className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm">
      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <TerminalIcon className="size-4" /> Your Claude now
      </span>
      {live.map((a) => {
        const s = sessionUsage(a, now);
        return (
          <span
            key={a.id}
            title={`Reported by your Claude Code ${formatRelative(a.last_report_at!, now)}`}
            className="inline-flex flex-wrap items-center gap-x-1.5 rounded-lg bg-muted/60 px-2.5 py-1 tabular-nums"
          >
            {s && (
              <>
                <span>
                  5h: <span className={cn("font-semibold", s.active ? tone(s.pct) : "text-muted-foreground")}>{s.active ? `${s.pct}%` : "–"}</span>
                </span>
                <span className="text-muted-foreground">·</span>
              </>
            )}
            <span>
              Week: <span className={cn("font-semibold", tone(a.effectiveUsage))}>{a.effectiveUsage}%</span>
            </span>
            <span className="text-muted-foreground">·</span>
            <span className="[overflow-wrap:anywhere]">{a.email}</span>
          </span>
        );
      })}
    </section>
  );
}
