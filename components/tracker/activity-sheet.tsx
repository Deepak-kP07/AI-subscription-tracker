"use client";

import { ListSkeleton } from "@/components/core/states";
import { useQuery } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { describeActivity } from "@/lib/tracker/activity";
import { api } from "@/lib/core/client";
import { formatDateTime, formatRelative } from "@/lib/core/time";
import type { ActivityEntry, Board } from "@/lib/tracker/types";

/** PRD F8: per-account drawer, or global "Recent activity" (last 50). */
export function ActivitySheet({
  board,
  accountId,
  onClose,
}: {
  board: Board;
  accountId: string | null;
  onClose: () => void;
}) {
  const account = accountId ? board.accounts.find((a) => a.id === accountId) : null;
  const query = useQuery({
    queryKey: ["activity", accountId ?? "all"],
    queryFn: () =>
      api<ActivityEntry[]>(`/api/tracker/activity?limit=50${accountId ? `&accountId=${encodeURIComponent(accountId)}` : ""}`),
    refetchInterval: 10_000,
  });
  const now = new Date();

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{account ? "Account activity" : "Recent activity"}</SheetTitle>
          <SheetDescription>{account ? account.email : "Last 50 changes by anyone"}</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          {query.isPending && <ListSkeleton rows={6} />}
          {query.isError && <p className="text-sm text-destructive">{query.error.message}</p>}
          {query.data?.length === 0 && <p className="text-sm text-muted-foreground">Nothing yet.</p>}
          <ol className="grid gap-3">
            {query.data?.map((e) => (
              <li key={e.id} className="border-l-2 pl-3 text-sm">
                <div>{describeActivity(e)}</div>
                <div className="text-xs text-muted-foreground" title={formatDateTime(e.created_at)}>
                  {formatRelative(e.created_at, now)} · {formatDateTime(e.created_at)}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </SheetContent>
    </Sheet>
  );
}
