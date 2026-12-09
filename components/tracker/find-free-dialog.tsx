"use client";

import { ArrowLeftIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useAction } from "@/lib/tracker/use-board";
import { api } from "@/lib/core/client";
import { findCandidates } from "@/lib/tracker/compute";
import { formatDuration, formatResetSchedule } from "@/lib/core/time";
import { TOOL_LABEL, type Board, type DerivedAccount, type Tool } from "@/lib/tracker/types";
import { cn } from "@/lib/utils";
import { useBoardUI } from "@/components/tracker/board-ui";
import { SimpleSelect } from "@/components/core/simple-select";
import { StateBadge } from "@/components/tracker/state-badge";
import { UsageBar } from "@/components/tracker/usage-bar";

/** PRD F5, the header's "Need more usage?" button. Pick a candidate, confirm the move. */
export function FindFreeDialog({
  board,
  initialTool,
  targetId,
  now,
  onClose,
}: {
  board: Board;
  initialTool: Tool | null;
  targetId?: string;
  now: Date;
  onClose: () => void;
}) {
  const { meId, isAdmin } = useBoardUI();
  const activeMembers = board.members.filter((m) => m.is_active);
  const accountsOf = (memberId: string) => board.accounts.filter((a) => a.members.some((m) => m.id === memberId));

  const myAccounts = accountsOf(meId);
  const [tool, setTool] = useState<Tool | "all">(initialTool ?? myAccounts[0]?.tool ?? "all");
  const [selectedId, setSelectedId] = useState<string | null>(targetId ?? null);
  const selected = board.accounts.find((a) => a.id === selectedId) ?? null;

  // Who is moving: defaults to me. When opened from an "assign someone" alert you can pick anyone.
  const [memberId, setMemberId] = useState<string>(meId);
  const memberAccounts = memberId ? accountsOf(memberId).filter((a) => a.id !== selectedId) : [];
  const defaultFrom = (target: DerivedAccount | null, list: DerivedAccount[]) =>
    list.find((a) => a.tool === target?.tool)?.id ?? list[0]?.id ?? "none";
  const [fromId, setFromId] = useState<string>(() => defaultFrom(selected, memberAccounts));
  const [removeFromOld, setRemoveFromOld] = useState(true);
  const [markOldFull, setMarkOldFull] = useState(false);

  const candidates = useMemo(
    () => findCandidates(board.accounts, tool === "all" ? null : tool, memberId || null),
    [board.accounts, tool, memberId],
  );
  const hasFree = candidates.some((c) => c.state === "free");

  const reassign = useAction(
    (v: { toAccountId: string; fromAccountId: string | null; memberId: string; removeFromOld: boolean; markOldFull: boolean }) =>
      api("/api/tracker/reassign", { body: v }),
    { success: "Moved — board updated" },
  );
  // Members cannot move themselves: they ask, and an admin approves.
  const request = useAction(
    (v: { toAccountId: string; fromAccountId: string | null; removeFromOld: boolean; markOldFull: boolean }) =>
      api("/api/tracker/requests", { body: v }),
    { success: "Request sent — an admin will approve it" },
  );

  const pick = (acc: DerivedAccount) => {
    setSelectedId(acc.id);
    setFromId(defaultFrom(acc, memberId ? accountsOf(memberId).filter((a) => a.id !== acc.id) : []));
  };

  const confirm = () => {
    if (!selected || !memberId) return;
    const from = fromId === "none" ? null : fromId;
    if (!isAdmin) {
      return request.mutate(
        { toAccountId: selected.id, fromAccountId: from, removeFromOld: from ? removeFromOld : false, markOldFull: from ? markOldFull : false },
        { onSuccess: onClose },
      );
    }
    reassign.mutate(
      {
        toAccountId: selected.id,
        fromAccountId: from,
        memberId,
        removeFromOld: from ? removeFromOld : false,
        markOldFull: from ? markOldFull : false,
      },
      { onSuccess: onClose },
    );
  };

  const fromAccount = board.accounts.find((a) => a.id === fromId) ?? null;
  const toolLabel = tool === "all" ? "" : `${TOOL_LABEL[tool]} `;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {!selected ? (
          <>
            <DialogHeader>
              <DialogTitle>Get an account</DialogTitle>
              <DialogDescription>Free accounts first, then in-use accounts with the lowest usage.</DialogDescription>
            </DialogHeader>
            <SimpleSelect
              ariaLabel="Tool"
              value={tool}
              onChange={setTool}
              options={[
                { value: "all", label: "All tools" },
                { value: "claude", label: "Claude" },
                { value: "cursor", label: "Cursor" },
              ]}
            />
            {candidates.length === 0 ? (
              <p className="rounded-lg bg-muted p-3 text-sm">No available {toolLabel}accounts right now.</p>
            ) : (
              <>
                {!hasFree && (
                  <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">
                    No free {toolLabel}accounts — lowest usage is {candidates[0].email} at {candidates[0].effectiveUsage}%
                  </p>
                )}
                <ul className="grid gap-2">
                  {candidates.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => pick(c)}
                        className="grid w-full gap-2 rounded-lg border p-3 text-left hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        <div className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.email}</span>
                          <StateBadge state={c.state} />
                        </div>
                        <UsageBar pct={c.effectiveUsage} autoZeroed={c.autoZeroed} compact />
                        <div className="text-xs text-muted-foreground">
                          {c.nextReset
                            ? `Resets in ${formatDuration(new Date(c.nextReset).getTime() - now.getTime())} · ${formatResetSchedule(c.reset_weekday, c.reset_time)}`
                            : "No weekly reset set"}
                          {c.members.length > 0 && ` · ${c.members.map((m) => m.name).join(", ")}`}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{isAdmin ? "Move to" : "Request"} {selected.email}</DialogTitle>
              <DialogDescription>
                {TOOL_LABEL[selected.tool]} · {selected.effectiveUsage}% used
                {selected.members.length > 0 && ` · shared with ${selected.members.map((m) => m.name).join(", ")}`}
              </DialogDescription>
            </DialogHeader>

            {/* Only admins can move someone else; everyone else moves themselves. */}
            <div className={isAdmin ? "grid gap-2" : "hidden"}>
              <Label htmlFor="who">Who is moving</Label>
              <SimpleSelect
                id="who"
                value={memberId}
                onChange={(id) => {
                  setMemberId(id);
                  setFromId(defaultFrom(selected, accountsOf(id).filter((a) => a.id !== selected.id)));
                }}
                options={activeMembers.map((m) => ({ value: m.id, label: m.id === meId ? `${m.name} (you)` : m.name }))}
              />
            </div>

            {!isAdmin && (
              <p className="rounded-lg bg-info-soft p-3 text-sm text-info">
                This sends a request. You are moved only after an admin approves it.
              </p>
            )}
            {memberAccounts.length > 0 && (
              <div className="grid gap-2">
                <Label htmlFor="from">Moving off</Label>
                <SimpleSelect
                  id="from"
                  value={fromId}
                  onChange={setFromId}
                  options={[
                    ...memberAccounts.map((a) => ({ value: a.id, label: `${a.email} (${a.effectiveUsage}%)` })),
                    { value: "none", label: "Keep all current accounts" },
                  ]}
                />
              </div>
            )}

            {fromAccount && (
              <div className="grid gap-3 rounded-lg bg-muted/60 p-3">
                <Label className="flex items-center gap-2 font-normal">
                  <Checkbox checked={removeFromOld} onCheckedChange={setRemoveFromOld} />
                  Remove {memberId === meId ? "you" : "them"} from {fromAccount.email}
                </Label>
                <Label className="flex items-center gap-2 font-normal">
                  <Checkbox checked={markOldFull} onCheckedChange={setMarkOldFull} />
                  Mark {fromAccount.email} as 100% used
                </Label>
              </div>
            )}

            <div className={cn("flex gap-2", targetId ? "justify-end" : "justify-between")}>
              {!targetId && (
                <Button variant="ghost" onClick={() => setSelectedId(null)}>
                  <ArrowLeftIcon /> Back
                </Button>
              )}
              <Button onClick={confirm} disabled={reassign.isPending || request.isPending || !memberId}>
                {isAdmin ? (reassign.isPending ? "Moving…" : "Confirm move") : request.isPending ? "Sending…" : "Send request"}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
