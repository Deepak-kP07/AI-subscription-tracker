"use client";

import {
  AlertTriangleIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  HistoryIcon,
  MoreVerticalIcon,
  PencilIcon,
  RepeatIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { HIDE_EXPIRED_AFTER_DAYS, isAutoHidden, isOverdue, resetScheduleLabel, usageSourceLabel } from "@/lib/tracker/compute";
import { formatDuration, formatRelative } from "@/lib/core/time";
import type { DerivedAccount } from "@/lib/tracker/types";
import { cn } from "@/lib/utils";
import { useBoardUI } from "@/components/tracker/board-ui";
import { StateBadge } from "@/components/tracker/state-badge";
import { SessionLine } from "@/components/tracker/session-line";
import { UsageBar } from "@/components/tracker/usage-bar";
import { UsagePopover } from "@/components/tracker/usage-popover";

export function renewalText(daysLeft: number | null, autoRenew: boolean): string | null {
  if (daysLeft === null) return null;
  if (daysLeft < 0) return autoRenew ? `Renewal date passed ${-daysLeft}d ago` : `Expired ${-daysLeft}d ago`;
  if (daysLeft === 0) return "Renews today";
  return `Renews in ${daysLeft}d`;
}

export function AccountCard({ account, now, meId }: { account: DerivedAccount; now: Date; meId: string | null }) {
  const ui = useBoardUI();
  const schedule = resetScheduleLabel(account);
  const msToReset = account.nextReset ? new Date(account.nextReset).getTime() - now.getTime() : null;
  const sub = account.subscription;
  const renewal = sub ? renewalText(account.daysLeft, sub.auto_renew) : null;
  const isMine = !!meId && account.members.some((m) => m.id === meId);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(account.email);
      toast.success("Email copied");
    } catch {
      toast.error("Could not copy");
    }
  };

  return (
    <article
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-xs",
        account.alerts.length > 0 && "border-warning/40",
        account.renewalStatus === "due_soon" && "border-warning/40 bg-warning-soft/60",
        isOverdue(account.renewalStatus) && "border-danger/40 bg-danger-soft/60",
        account.hidden && "opacity-60",
        isMine && "ring-2 ring-info/50",
        isMine && account.renewalStatus !== "due_soon" && !isOverdue(account.renewalStatus) && "bg-info-soft",
      )}
    >
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <h3 className="truncate text-sm font-semibold" title={account.email}>
              {account.email}
            </h3>
            {account.hidden && (
              <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                hidden
              </span>
            )}
            <Button variant="ghost" size="icon-xs" onClick={copy} aria-label="Copy email">
              <CopyIcon />
            </Button>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {account.members.length === 0 ? (
              <span className="text-xs text-muted-foreground">Unassigned</span>
            ) : (
              account.members.map((m) => (
                <span
                  key={m.id}
                  className={cn(
                    "rounded-full bg-secondary px-2 py-0.5 text-xs",
                    m.id === meId && "bg-info-soft font-medium text-info",
                  )}
                >
                  {m.name}
                </span>
              ))
            )}
          </div>
        </div>
        <StateBadge state={account.state} />
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Account actions" />}>
            <MoreVerticalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            {ui.canEdit(account) && (
              <DropdownMenuItem onClick={() => ui.open({ kind: "account", accountId: account.id })}>
                <PencilIcon /> {ui.isAdmin ? "Edit / assign" : "Edit"}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => ui.open({ kind: "findFree", tool: account.tool })}>
              <RepeatIcon /> Find a replacement
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => ui.open({ kind: "activity", accountId: account.id })}>
              <HistoryIcon /> Activity
            </DropdownMenuItem>
            {!ui.isAdmin ? null : account.hidden ? (
              <DropdownMenuItem onClick={() => ui.setHidden(account, false)}>
                <EyeIcon /> Unhide
              </DropdownMenuItem>
            ) : isAutoHidden(account) ? (
              <DropdownMenuItem disabled>
                <EyeOffIcon /> Auto-hidden ({HIDE_EXPIRED_AFTER_DAYS}+ days past renewal)
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={() => ui.setHidden(account, true)}>
                <EyeOffIcon /> Hide
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <UsagePopover
        account={account}
        className="w-full cursor-pointer rounded-lg p-1 -m-1 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <UsageBar pct={account.effectiveUsage} autoZeroed={account.autoZeroed} />
      </UsagePopover>

      <div className="grid gap-1 text-xs text-muted-foreground">
        <SessionLine account={account} now={now} />
        <div>
          {msToReset !== null && schedule ? (
            <>
              <span className="font-medium text-foreground">Resets in {formatDuration(msToReset)}</span> · {schedule}
            </>
          ) : (
            <span>No weekly reset set</span>
          )}
        </div>
        {sub && (
          <div className="truncate">
            {ui.isAdmin && sub.plan_name}
            {renewal && (
              <>
                {ui.isAdmin && " · "}
                <span
                  className={cn(
                    isOverdue(account.renewalStatus) && "font-medium text-danger",
                    account.renewalStatus === "due_soon" && "font-medium text-warning",
                  )}
                >
                  {renewal}
                </span>
              </>
            )}
          </div>
        )}
        <div>
          {usageSourceLabel(account, (iso) => formatRelative(iso, now))}
        </div>
        {ui.isAdmin && account.notes && <div className="line-clamp-2 italic">{account.notes}</div>}
      </div>

      {account.alerts.length > 0 && (
        <ul className="grid gap-1 border-t pt-2 text-xs">
          {account.alerts.map((a) => (
            <li key={a.id} className="flex gap-1.5 text-warning">
              <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" />
              {a.message}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
