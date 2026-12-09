"use client";

import {
  AlertTriangleIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronsUpDownIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  HistoryIcon,
  MoreVerticalIcon,
  PencilIcon,
  RepeatIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { compareUseFirst, HIDE_EXPIRED_AFTER_DAYS, isAutoHidden, isOverdue, monthlyCost, resetScheduleLabel, STATE_RANK, usageSourceLabel } from "@/lib/tracker/compute";
import { formatDate, formatDuration, formatRelative } from "@/lib/core/time";
import { formatMoney } from "@/lib/tracker/money";
import { TOOL_LABEL, type DerivedAccount } from "@/lib/tracker/types";
import { cn } from "@/lib/utils";
import { useBoardUI } from "@/components/tracker/board-ui";
import { RenewalBadge, StateBadge } from "@/components/tracker/state-badge";
import { SessionLine } from "@/components/tracker/session-line";
import { UsageBar } from "@/components/tracker/usage-bar";
import { UsagePopover } from "@/components/tracker/usage-popover";

type SortKey =
  | "email"
  | "tool"
  | "members"
  | "state"
  | "usage"
  | "reset"
  | "plan"
  | "cost"
  | "renewal"
  | "days"
  | "status"
  | "card"
  | "updated";
type SortDir = "asc" | "desc";

const RENEWAL_RANK: Record<DerivedAccount["renewalStatus"], number> = {
  expired: 0,
  renewal_passed: 1,
  due_soon: 2,
  active: 3,
  no_date: 4,
  no_plan: 5,
};

/** Sort value for a column; null always sorts last, whichever direction. */
function sortValue(a: DerivedAccount, key: SortKey): string | number | null {
  const sub = a.subscription;
  switch (key) {
    case "email":
      return a.email;
    case "tool":
      return a.tool;
    case "members":
      return a.members.length ? a.members.map((m) => m.name).join(", ").toLowerCase() : null;
    case "state":
      return STATE_RANK[a.state];
    case "usage":
      return a.effectiveUsage;
    case "reset":
      return a.nextReset ? new Date(a.nextReset).getTime() : null;
    case "plan":
      return sub?.plan_name.toLowerCase() ?? null;
    case "cost":
      return sub ? monthlyCost(sub) : null;
    case "renewal":
      return sub?.renewal_date ?? null;
    case "days":
      return a.daysLeft;
    case "status":
      return RENEWAL_RANK[a.renewalStatus];
    case "card":
      return sub?.card_name?.toLowerCase() ?? null;
    case "updated":
      return a.usage_updated_at;
  }
}

function sortAccounts(accounts: DerivedAccount[], key: SortKey, dir: SortDir): DerivedAccount[] {
  const tie = (a: DerivedAccount, b: DerivedAccount) => a.tool.localeCompare(b.tool) || a.email.localeCompare(b.email);
  return [...accounts].sort((a, b) => {
    // Expired / past-renewal accounts stay on top whatever the sort; the sort applies within each group.
    const aOver = isOverdue(a.renewalStatus);
    if (aOver !== isOverdue(b.renewalStatus)) return aOver ? -1 : 1;
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    if (x === null && y === null) return tie(a, b);
    if (x === null) return 1;
    if (y === null) return -1;
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return c !== 0 ? (dir === "asc" ? c : -c) : tie(a, b);
  });
}

function DaysCell({
  days,
  autoRenew,
  status,
}: {
  days: number | null;
  autoRenew: boolean;
  status: DerivedAccount["renewalStatus"];
}) {
  if (days === null) return <span className="text-muted-foreground">—</span>;
  const text = days < 0 ? (autoRenew ? `passed ${-days}d` : `expired ${-days}d`) : days === 0 ? "today" : `${days}d`;
  const tone =
    status === "expired"
      ? "font-medium text-danger"
      : status === "renewal_passed"
        ? "text-danger"
        : status === "due_soon"
          ? "font-medium text-warning"
          : "";
  return <span className={cn("tabular-nums", tone)}>{text}</span>;
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function SortHeader({
  label,
  k,
  sort,
  onSort,
  className,
  align,
}: {
  label: string;
  k: SortKey;
  sort: { key: SortKey; dir: SortDir } | null;
  onSort: (k: SortKey) => void;
  className?: string;
  align?: "right";
}) {
  const active = sort?.key === k;
  const Icon = !active ? ChevronsUpDownIcon : sort?.dir === "asc" ? ArrowUpIcon : ArrowDownIcon;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort?.dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn("sticky top-0 z-20 border-b bg-muted px-3 py-2 text-left text-xs font-semibold whitespace-nowrap", className)}
    >
      <button
        type="button"
        onClick={() => onSort(k)}
        className={cn(
          "inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
          align === "right" && "flex-row-reverse",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {label}
        <Icon className={cn("size-3", !active && "opacity-50")} />
      </button>
    </th>
  );
}

/**
 * Spreadsheet-style view of every account: sortable columns, sticky header and email column.
 * With `useFirst` on, rows follow the "Use first" order; clicking a column header switches it off.
 */
export function AccountsTable({
  accounts,
  now,
  meId,
  useFirst = false,
  onUseFirstChange,
}: {
  accounts: DerivedAccount[];
  now: Date;
  meId: string;
  useFirst?: boolean;
  onUseFirstChange?: (on: boolean) => void;
}) {
  const ui = useBoardUI();
  const [colSort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "tool", dir: "asc" });
  const sort = useFirst ? null : colSort;
  const rows = useMemo(
    () => (useFirst ? [...accounts].sort(compareUseFirst) : sortAccounts(accounts, colSort.key, colSort.dir)),
    [accounts, colSort, useFirst],
  );
  const overdueCount = rows.filter((r) => isOverdue(r.renewalStatus)).length;

  const onSort = (key: SortKey) => {
    if (useFirst) {
      onUseFirstChange?.(false);
      setSort({ key, dir: "asc" });
      return;
    }
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  };

  const copy = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      toast.success("Email copied");
    } catch {
      toast.error("Could not copy");
    }
  };

  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        No accounts match these filters.
      </p>
    );
  }

  const th = { sort, onSort };
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="max-h-[calc(100dvh-8rem)] min-h-64 overflow-auto">
        <table className={cn("w-full border-separate border-spacing-0 text-sm", ui.isAdmin ? "min-w-[1640px]" : "min-w-[980px]")}>
          <thead>
            <tr>
              <SortHeader label="Account email" k="email" {...th} className="left-0 z-30 min-w-64 border-r" />
              <SortHeader label="Tool" k="tool" {...th} />
              <SortHeader label="Used by" k="members" {...th} />
              <SortHeader label="State" k="state" {...th} />
              <SortHeader label="Weekly usage" k="usage" {...th} className="min-w-44" />
              <SortHeader label="Resets" k="reset" {...th} />
              {ui.isAdmin && (
                <>
                  <SortHeader label="Plan" k="plan" {...th} />
                  <SortHeader label="Cost" k="cost" {...th} />
                  <SortHeader label="Renewal" k="renewal" {...th} />
                </>
              )}
              <SortHeader label="Days left" k="days" {...th} />
              <SortHeader label="Renewal status" k="status" {...th} />
              {ui.isAdmin && (
                <>
                  <th scope="col" className="sticky top-0 z-20 border-b bg-muted px-3 py-2 text-left text-xs font-semibold whitespace-nowrap text-muted-foreground">
                    Auto-renew
                  </th>
                  <SortHeader label="Card" k="card" {...th} />
                  <th scope="col" className="sticky top-0 z-20 border-b bg-muted px-3 py-2 text-right text-xs font-semibold whitespace-nowrap text-muted-foreground">
                    Pending
                  </th>
                  <th scope="col" className="sticky top-0 z-20 border-b bg-muted px-3 py-2 text-left text-xs font-semibold whitespace-nowrap text-muted-foreground">
                    Notes
                  </th>
                </>
              )}
              <SortHeader label="Usage updated" k="updated" {...th} />
              <th scope="col" className="sticky top-0 z-20 border-b bg-muted px-3 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const sub = a.subscription;
              const schedule = resetScheduleLabel(a);
              const msToReset = a.nextReset ? new Date(a.nextReset).getTime() - now.getTime() : null;
              const pending = sub ? Number(sub.pending_invoice) : 0;
              const mine = a.members.some((m) => m.id === meId);
              const overdue = isOverdue(a.renewalStatus);
              const dueSoon = a.renewalStatus === "due_soon";
              const tone = overdue
                ? "bg-danger-soft group-hover:bg-danger-soft"
                : dueSoon
                  ? "bg-warning-soft group-hover:bg-warning-soft"
                  : mine
                    ? "bg-info-soft group-hover:bg-info-soft" // the accounts you are on
                    : "";
              const cell = cn("border-b px-3 py-2 align-middle whitespace-nowrap", tone);
              const editable = ui.canEdit(a); // admins, or someone assigned to this account
              return (
                <tr
                  key={a.id}
                  onClick={editable ? () => ui.open({ kind: "account", accountId: a.id }) : undefined}
                  className={cn("group hover:bg-muted", editable && "cursor-pointer", a.hidden && "opacity-60")}
                >
                  <td
                    className={cn(
                      cell,
                      "sticky left-0 z-10 border-r",
                      // The row's tint (overdue / due soon / yours) already marks it; the
                      // sticky cell only needs an opaque background when there is no tint.
                      !overdue && !dueSoon && !mine && "bg-card group-hover:bg-muted",
                    )}
                  >
                    <div className="flex items-center gap-1.5" onClick={stop}>
                      {a.alerts.length > 0 && (
                        <span title={a.alerts.map((x) => x.message).join("\n")} className="shrink-0 text-warning">
                          <AlertTriangleIcon className="size-3.5" aria-label="Has alerts" />
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={!editable}
                        onClick={() => ui.open({ kind: "account", accountId: a.id })}
                        className="min-w-0 truncate rounded text-left font-medium enabled:hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                        title={a.email}
                      >
                        {a.email}
                      </button>
                      {mine && (
                        <span className="shrink-0 rounded-full bg-info px-1.5 py-0.5 text-[10px] font-semibold text-background" title="You are assigned to this account">
                          You
                        </span>
                      )}
                      {a.hidden && (
                        <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          hidden
                        </span>
                      )}
                      <Button variant="ghost" size="icon-xs" onClick={() => void copy(a.email)} aria-label={`Copy ${a.email}`} className="ml-auto shrink-0">
                        <CopyIcon />
                      </Button>
                    </div>
                  </td>
                  <td className={cell}>{TOOL_LABEL[a.tool]}</td>
                  <td className={cn(cell, "max-w-56")}>
                    {a.members.length === 0 ? (
                      <span className="text-muted-foreground">Unassigned</span>
                    ) : (
                      <span className="block truncate" title={a.members.map((m) => m.name).join(", ")}>
                        {a.members.map((m) => m.name).join(", ")}
                      </span>
                    )}
                  </td>
                  <td className={cell}>
                    <StateBadge state={a.state} />
                  </td>
                  <td className={cell} onClick={stop}>
                    <UsagePopover
                      account={a}
                      className="-mx-1 block w-44 cursor-pointer rounded-md px-1 py-0.5 text-left outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <UsageBar pct={a.effectiveUsage} autoZeroed={a.autoZeroed} compact />
                    </UsagePopover>
                    <SessionLine account={a} now={now} className="mt-0.5" />
                  </td>
                  <td className={cell}>
                    {msToReset !== null && schedule ? (
                      <div className="leading-tight">
                        <div className="font-medium">in {formatDuration(msToReset)}</div>
                        <div className="text-xs text-muted-foreground">{schedule}</div>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  {/* Plan, cost and renewal date are billing details: admins only. Members still see days left. */}
                  {ui.isAdmin && (
                    <>
                      <td className={cn(cell, "max-w-56")}>
                        {sub ? (
                          <span className="flex items-center gap-1.5">
                            <span className="truncate" title={sub.plan_name}>
                              {sub.plan_name}
                            </span>
                            {a.planSharedBy > 1 && (
                              <span
                                className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium"
                                title={`One billing shared by ${a.planSharedBy} accounts: one payment, one renewal`}
                              >
                                shared ×{a.planSharedBy}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className={cn(cell, "tabular-nums")}>
                        {sub ? `${formatMoney(Number(sub.cost), sub.currency)}/${sub.billing_cycle === "annual" ? "yr" : "mo"}` : "—"}
                      </td>
                      <td className={cn(cell, "tabular-nums")}>{sub ? formatDate(sub.renewal_date) : "—"}</td>
                    </>
                  )}
                  <td className={cell}>{sub ? <DaysCell days={a.daysLeft} autoRenew={sub.auto_renew} status={a.renewalStatus} /> : "—"}</td>
                  <td className={cell}>
                    <RenewalBadge status={a.renewalStatus} />
                  </td>
                  {ui.isAdmin && (
                    <>
                      <td className={cell}>{sub ? (sub.auto_renew ? "Yes" : "No") : "—"}</td>
                      <td className={cn(cell, "max-w-40")}>
                        <span className="block truncate" title={sub?.card_name ?? undefined}>
                          {sub?.card_name ?? "—"}
                        </span>
                      </td>
                      <td className={cn(cell, "text-right tabular-nums")}>{pending > 0 && sub ? formatMoney(pending, sub.currency) : "—"}</td>
                      <td className={cn(cell, "max-w-64")}>
                        {a.notes || sub?.notes ? (
                          <span className="block truncate text-muted-foreground" title={[a.notes, sub?.notes].filter(Boolean).join("\n")}>
                            {[a.notes, sub?.notes].filter(Boolean).join(" · ")}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </>
                  )}
                  <td
                    className={cn(
                      cell,
                      "text-xs",
                      a.alerts.some((x) => x.type === "stale" || x.type === "no_report") ? "font-medium text-warning" : "text-muted-foreground",
                    )}
                    title={
                      a.alerts.some((x) => x.type === "no_report")
                        ? "Claude Code hasn't reported this account's usage for a while. Open Claude Code on it and type hi."
                        : a.alerts.some((x) => x.type === "stale")
                          ? "Nobody has updated this usage for a while, so the number may be out of date"
                          : undefined
                    }
                  >
                    {a.alerts.some((x) => x.type === "stale" || x.type === "no_report") && "⚠ "}
                    {a.usage_updated_at ? usageSourceLabel(a, (iso) => formatRelative(iso, now)) : "never"}
                  </td>
                  <td className={cn(cell, "text-right")} onClick={stop}>
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${a.email}`} />}>
                        <MoreVerticalIcon />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-64">
                        {editable && (
                          <DropdownMenuItem onClick={() => ui.open({ kind: "account", accountId: a.id })}>
                            <PencilIcon /> {ui.isAdmin ? "Edit / assign" : "Edit"}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => ui.open({ kind: "findFree", tool: a.tool })}>
                          <RepeatIcon /> Find a replacement
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => ui.open({ kind: "activity", accountId: a.id })}>
                          <HistoryIcon /> Activity
                        </DropdownMenuItem>
                        {!ui.isAdmin ? null : a.hidden ? (
                          <DropdownMenuItem onClick={() => ui.setHidden(a, false)}>
                            <EyeIcon /> Unhide
                          </DropdownMenuItem>
                        ) : isAutoHidden(a) ? (
                          <DropdownMenuItem disabled>
                            <EyeOffIcon /> Auto-hidden ({HIDE_EXPIRED_AFTER_DAYS}+ days past renewal)
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => ui.setHidden(a, true)}>
                            <EyeOffIcon /> Hide
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="border-t bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
        {rows.length} account{rows.length === 1 ? "" : "s"} ·{" "}
        {overdueCount > 0 && <span className="font-medium text-danger">{overdueCount} past renewal, pinned on top · </span>}
        {ui.isAdmin ? "click a row to edit · click a usage bar to update it" : "you can update the accounts you are assigned to (blue edge)"}
      </div>
    </div>
  );
}
