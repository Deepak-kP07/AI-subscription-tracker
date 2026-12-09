"use client";

import { ListSkeleton } from "@/components/core/states";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ACTIVITY_GROUPS, describeActivity } from "@/lib/tracker/activity";
import { api } from "@/lib/core/client";
import { formatDateTime, formatRelative } from "@/lib/core/time";
import type { ActivityEntry, AdminMember } from "@/lib/tracker/types";
import { SimpleSelect } from "@/components/core/simple-select";

const PAGE = 50;
const EVERYONE = "all";

/** Every change anyone has made, newest first. Filter by person and by kind of change. */
export function ActivityTab({ members }: { members: AdminMember[] }) {
  const [person, setPerson] = useState(EVERYONE);
  const [group, setGroup] = useState("all");

  const actions = ACTIVITY_GROUPS.find((g) => g.value === group)?.actions ?? [];
  const query = useInfiniteQuery({
    queryKey: ["admin", "activity", person, group],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ limit: String(PAGE) });
      if (person !== EVERYONE) p.set("memberId", person);
      if (actions.length) p.set("actions", actions.join(","));
      if (pageParam !== null) p.set("before", String(pageParam));
      return api<ActivityEntry[]>(`/api/tracker/activity?${p}`);
    },
    getNextPageParam: (last) => (last.length === PAGE ? last[last.length - 1].id : undefined),
    refetchInterval: 15_000,
  });
  const entries = query.data?.pages.flat() ?? [];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="act-person">Person</Label>
          <SimpleSelect
            id="act-person"
            className="w-48"
            value={person}
            onChange={setPerson}
            options={[{ value: EVERYONE, label: "Everyone" }, ...members.map((m) => ({ value: m.id, label: m.name }))]}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="act-type">What they did</Label>
          <SimpleSelect
            id="act-type"
            className="w-52"
            value={group}
            onChange={setGroup}
            options={ACTIVITY_GROUPS.map((g) => ({ value: g.value, label: g.label }))}
          />
        </div>
      </div>

      {query.isPending && <ListSkeleton rows={6} />}
      {query.isError && <p className="text-sm text-destructive">{query.error.message}</p>}
      {query.isSuccess && entries.length === 0 && (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing matches these filters.</p>
      )}

      {entries.length > 0 && (
        <ol className="grid gap-0 rounded-xl border bg-card" aria-label="Activity">
          {entries.map((e) => (
            <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b px-4 py-2.5 text-sm last:border-0">
              <span className="min-w-0 flex-1">{describeActivity(e)}</span>
              <span className="text-xs whitespace-nowrap text-muted-foreground" title={formatDateTime(e.created_at)}>
                {formatRelative(e.created_at)} · {formatDateTime(e.created_at)}
              </span>
            </li>
          ))}
        </ol>
      )}

      {query.hasNextPage && (
        <div>
          <Button variant="outline" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
            {query.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}
