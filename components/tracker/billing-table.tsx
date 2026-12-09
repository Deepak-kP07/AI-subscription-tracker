"use client";

import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/core/time";
import { formatMoney, formatTotals } from "@/lib/tracker/money";
import { CURRENCIES, TOOL_LABEL, type Board, type Currency, type DerivedSubscription } from "@/lib/tracker/types";
import { activeMonthlyTotals, isActivePlan, projectBills } from "@/lib/tracker/projection";
import { todayIstIso } from "@/lib/core/time";
import { cn } from "@/lib/utils";
import { ProjectedBill } from "@/components/tracker/projected-bill";
import { useBoardUI } from "@/components/tracker/board-ui";

function daysCell(days: number | null, autoRenew: boolean, status: DerivedSubscription["renewalStatus"]) {
  if (days === null) return <span className="text-muted-foreground">—</span>;
  const tone =
    status === "expired" || status === "renewal_passed"
      ? "text-danger"
      : status === "due_soon"
        ? "font-medium text-warning"
        : "";
  const text = days < 0 ? (autoRenew ? `passed ${-days}d` : `expired ${-days}d`) : days === 0 ? "today" : `${days}d`;
  return <span className={cn("tabular-nums", tone)}>{text}</span>;
}

/** PRD F7 billing view. Scrolls horizontally on phone. */
export function BillingTable({ board }: { board: Board }) {
  const ui = useBoardUI();
  const subs = board.subscriptions;
  const pendingTotals = Object.fromEntries(CURRENCIES.map((c) => [c, 0])) as Record<Currency, number>;
  for (const s of subs) pendingTotals[s.currency] += Number(s.pending_invoice || 0);
  const today = todayIstIso(new Date(board.serverNow));
  const projection = projectBills(subs, today);
  const monthly = formatTotals(activeMonthlyTotals(subs, today)); // active plans only, like the bill
  const hasPending = CURRENCIES.some((c) => pendingTotals[c] > 0);

  return (
    <div className="grid gap-3">
      <ProjectedBill projection={projection} runRate={monthly} />
      <div className="flex justify-end">
        <Button onClick={() => ui.open({ kind: "subscription", subscriptionId: null })}>
          <PlusIcon /> Add subscription
        </Button>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table className="min-w-[860px]">
          <TableHeader>
            <TableRow>
              <TableHead>Plan</TableHead>
              <TableHead>Tool</TableHead>
              <TableHead className="text-right">Cost</TableHead>
              <TableHead>Cycle</TableHead>
              <TableHead className="text-right">Per month</TableHead>
              <TableHead>Renewal</TableHead>
              <TableHead>Days left</TableHead>
              <TableHead>Auto-renew</TableHead>
              <TableHead>Card</TableHead>
              <TableHead className="text-right">Pending</TableHead>
              <TableHead className="text-right">Accounts</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {subs.length === 0 && (
              <TableRow>
                <TableCell colSpan={11} className="py-8 text-center text-muted-foreground">
                  No subscriptions yet.
                </TableCell>
              </TableRow>
            )}
            {subs.map((s) => (
              <TableRow
                key={s.id}
                className={cn(
                  "cursor-pointer",
                  s.renewalStatus === "expired" || s.renewalStatus === "renewal_passed"
                    ? "bg-danger-soft hover:bg-danger-soft"
                    : s.renewalStatus === "due_soon" && "bg-warning-soft hover:bg-warning-soft",
                )}
                onClick={() => ui.open({ kind: "subscription", subscriptionId: s.id })}
              >
                <TableCell className="font-medium">
                  {s.plan_name}
                  {!isActivePlan(s, today) && (
                    <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground" title="Not counted in the bill: expired, or no account is on it">
                      not billed
                    </span>
                  )}
                </TableCell>
                <TableCell>{TOOL_LABEL[s.tool]}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(Number(s.cost), s.currency)}</TableCell>
                <TableCell className="capitalize">{s.billing_cycle}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(s.monthlyCost, s.currency)}</TableCell>
                <TableCell className="tabular-nums">{formatDate(s.renewal_date)}</TableCell>
                <TableCell>{daysCell(s.daysLeft, s.auto_renew, s.renewalStatus)}</TableCell>
                <TableCell>{s.auto_renew ? "Yes" : "No"}</TableCell>
                <TableCell className="max-w-40 truncate">{s.card_name ?? "—"}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {Number(s.pending_invoice) > 0 ? formatMoney(Number(s.pending_invoice), s.currency) : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {s.accountIds.length}
                  {s.accountIds.length > 1 && (
                    <span className="ml-1.5 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium">shared</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={4} className="font-medium">
                Monthly total, active plans (annual ÷ 12)
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{monthly}</TableCell>
              <TableCell colSpan={4} />
              <TableCell className="text-right tabular-nums">{hasPending ? formatTotals(pendingTotals) : "—"}</TableCell>
              <TableCell />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}
