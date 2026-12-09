"use client";

import { CheckIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/core/client";
import { formatRelative } from "@/lib/core/time";
import type { BoardResponse } from "@/lib/tracker/types";
import { useAction } from "@/lib/tracker/use-board";

/**
 * Open account requests. An admin sees everyone's, with Approve / Reject; a member sees their own,
 * with Cancel. Nothing is shown when there are none.
 */
export function RequestsPanel({ board, now }: { board: BoardResponse; now: Date }) {
  const isAdmin = board.me.is_admin;
  const decide = useAction(
    (v: { id: string; action: "approve" | "reject" | "cancel"; done: string }) => api(`/api/tracker/requests/${v.id}`, { body: { action: v.action } }),
    { success: (v) => v.done },
  );
  if (board.requests.length === 0) return null;

  const memberName = (id: string) => board.members.find((m) => m.id === id)?.name ?? "Someone";
  const account = (id: string | null) => (id ? board.accounts.find((a) => a.id === id) : undefined);

  return (
    <section
      aria-label="Account requests"
      className="grid gap-2 rounded-xl border border-info/40 bg-info-soft p-3"
    >
      <h2 className="text-sm font-semibold">
        {isAdmin ? `Account requests (${board.requests.length})` : "Your request is waiting for an admin"}
      </h2>
      <ul className="grid gap-2">
        {board.requests.map((r) => {
          const to = account(r.to_account_id);
          const from = account(r.from_account_id);
          const who = memberName(r.member_id);
          const toLabel = to ? to.email : "an account that is no longer listed";
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-background px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{isAdmin ? who : "You"}</span> {isAdmin ? "wants" : "asked for"}{" "}
                <span className="font-medium [overflow-wrap:anywhere]">{toLabel}</span>
                {to && (
                  <span className="text-muted-foreground">
                    {" "}
                    ({to.effectiveUsage}% used{to.members.length > 0 ? `, shared with ${to.members.map((m) => m.name).join(", ")}` : ", free"})
                  </span>
                )}
                {from && (
                  <span className="text-muted-foreground">
                    {" "}
                    · {r.remove_from_old ? "leaving" : "keeping"} {from.email}
                    {r.mark_old_full ? ", marking it 100% used" : ""}
                  </span>
                )}
                <span className="text-xs text-muted-foreground"> · {formatRelative(r.created_at, now)}</span>
              </span>
              <span className="flex gap-2">
                {isAdmin ? (
                  <>
                    <Button
                      size="sm"
                      disabled={decide.isPending || !to}
                      onClick={() => decide.mutate({ id: r.id, action: "approve", done: `${who} moved to ${toLabel}` })}
                    >
                      <CheckIcon /> Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={decide.isPending}
                      onClick={() => decide.mutate({ id: r.id, action: "reject", done: `Rejected ${who}'s request` })}
                    >
                      <XIcon /> Reject
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, action: "cancel", done: "Request cancelled" })}>
                    Cancel request
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
