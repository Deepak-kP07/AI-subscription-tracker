"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/core/client";
import type { AutoUsageStatus, MemberRow } from "@/lib/tracker/types";
import { AutoUsageState } from "@/components/tracker/profile-section";

/** Admin: who has connected Claude Code to the tracker, and who on a Claude account hasn't yet. */
export function AutoUsageTab({ members }: { members: MemberRow[] }) {
  const q = useQuery({
    queryKey: ["admin", "auto-usage"],
    queryFn: () => api<AutoUsageStatus[]>("/api/tracker/usage-report/status"),
    refetchInterval: 30_000,
  });
  if (q.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (q.isError) return <p className="text-sm text-destructive">{q.error.message}</p>;

  const byId = new Map(members.map((m) => [m.id, m]));
  const rows = q.data
    .map((s) => ({ s, m: byId.get(s.member_id) }))
    .filter((r): r is { s: AutoUsageStatus; m: MemberRow } => !!r.m && r.m.is_active)
    .sort((a, b) => Number(a.s.connected) - Number(b.s.connected) || a.m.name.localeCompare(b.m.name));
  const connected = rows.filter((r) => r.s.connected).length;

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Everyone who is, or has been, on a Claude account. {connected} of {rows.length} connected. People who aren&apos;t see a
        &ldquo;Set up&rdquo; box on the board until their first report arrives.
      </p>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">Nobody has been on a Claude account yet.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {rows.map(({ s, m }) => (
            <li key={s.member_id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-3 py-2.5 text-sm">
              <span className="w-40 shrink-0 font-medium">{m.name}</span>
              <span className="min-w-0 flex-1">
                <AutoUsageState s={s} />
                {!s.eligible && <span className="text-xs text-muted-foreground"> · not on a Claude account</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
