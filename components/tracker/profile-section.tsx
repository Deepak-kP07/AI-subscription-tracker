"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2Icon, CircleDashedIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/core/client";
import { formatRelative } from "@/lib/core/time";
import type { AutoUsageStatus } from "@/lib/tracker/types";
import { AutoUsageDialog, VIA_LABEL } from "@/components/tracker/auto-usage-dialog";

/** One line describing a person's automatic usage setup. Shared by the profile and the admin list. */
export function AutoUsageState({ s }: { s: AutoUsageStatus }) {
  if (s.connected && s.lastReportAt) {
    return (
      <span className="inline-flex items-start gap-1.5">
        {s.lastEmailKnown ? (
          <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" />
        ) : (
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
        )}
        <span>
          Connected · last report {formatRelative(s.lastReportAt)}
          {s.lastVia && ` via ${VIA_LABEL[s.lastVia]}`} for <span className="font-medium">{s.lastEmail}</span>
          {!s.lastEmailKnown && <span className="text-warning"> (not an account in the tracker)</span>}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
      <CircleDashedIcon className="size-4 shrink-0" />
      {s.setUp ? "Setup opened, no report yet" : "Not set up"}
    </span>
  );
}

/**
 * Profile: whether this person's Claude Code reports usage by itself. Only for people who are, or have
 * been, on a Claude account (or set it up anyway). On your own profile you can open the setup again,
 * e.g. for another computer.
 */
export function TrackerProfileSection({ memberId, own }: { memberId: string; own: boolean }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["tracker", "auto-usage", memberId],
    queryFn: () => api<AutoUsageStatus>(`/api/tracker/usage-report/status?member=${memberId}`),
  });
  const s = q.data;
  if (!s || (!s.eligible && !s.setUp)) return null;

  return (
    <section className="grid gap-3 rounded-2xl border bg-card p-4" aria-label="Automatic Claude usage">
      <h2 className="text-sm font-semibold">Account tracker · automatic Claude usage</h2>
      <p className="text-sm">
        <AutoUsageState s={s} />
      </p>
      {own && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
            {s.connected ? "Change mode or set up another computer" : "Set up"}
          </Button>
          <span className="text-xs text-muted-foreground">
            Terminal mode reports after each Terminal message; background mode every 5 minutes, for VS Code and Desktop.
          </span>
        </div>
      )}
      {open && <AutoUsageDialog memberId={memberId} onClose={() => setOpen(false)} />}
    </section>
  );
}
