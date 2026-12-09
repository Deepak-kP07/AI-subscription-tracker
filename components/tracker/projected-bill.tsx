"use client";

import { useMemo } from "react";
import type { BillProjection } from "@/lib/tracker/projection";
import { formatDate } from "@/lib/core/time";
import { formatMoney, formatTotals } from "@/lib/tracker/money";
import { CURRENCIES } from "@/lib/tracker/types";
import { cn } from "@/lib/utils";

const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
};

const hasAny = (t: Record<string, number>) => CURRENCIES.some((c) => t[c] > 0);

/** What will actually be charged: this month and the months ahead, annual plans included. */
export function ProjectedBill({ projection, runRate }: { projection: BillProjection; runRate: string }) {
  const { months, pending, skipped } = projection;
  const next = months[1] ?? months[0];
  const grand = useMemo(() => {
    const t = { USD: 0, INR: 0 };
    for (const m of months) for (const c of CURRENCIES) t[c] += m.totals[c];
    return t;
  }, [months]);

  const stat = (label: string, value: string, hint?: string) => (
    <div className="rounded-lg border bg-background p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  );

  return (
    <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label="Projected bill">
      <div>
        <h2 className="text-sm font-semibold">Projected bill</h2>
        <p className="text-xs text-muted-foreground">
          Active plans only. Each month = every monthly plan + any annual plan renewing that month (at its full price). Open a month to see what is in it.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {stat("Next month", formatTotals(next.totals), monthLabel(next.key))}
        {stat("This month", formatTotals(months[0].totals), monthLabel(months[0].key))}
        {stat(`Next ${months.length} months`, formatTotals(grand), `${monthLabel(months[0].key)} – ${monthLabel(months[months.length - 1].key)}`)}
        {stat("Monthly average", runRate, "annual plans ÷ 12")}
      </div>
      {hasAny(pending) && (
        <p className="text-sm">
          <span className="font-medium">Pending invoices already raised:</span>{" "}
          <span className="tabular-nums">{formatTotals(pending)}</span>
        </p>
      )}
      <div className="divide-y rounded-lg border">
        {months.map((m, i) => (
          <details key={m.key} open={i === 1} className="group">
            <summary className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-muted/60">
              <span className="font-medium">
                {monthLabel(m.key)}
                {i <= 1 && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{i === 0 ? "this month" : "next month"}</span>}
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {m.items.length} payment{m.items.length === 1 ? "" : "s"}
                </span>
              </span>
              <span className="font-semibold tabular-nums">{hasAny(m.totals) ? formatTotals(m.totals) : "—"}</span>
            </summary>
            {m.items.length > 0 && (
              <ul className="grid gap-1 border-t bg-muted/30 px-3 py-2 text-sm">
                {m.items.map((it) => (
                  <li key={`${it.subscriptionId}-${it.date ?? "none"}`} className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span>
                      <span className="tabular-nums text-muted-foreground">{it.date ? formatDate(it.date) : "no date set"}</span> · {it.planName}
                      <span
                        className={cn(
                          "ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                          it.cycle === "annual" ? "tag-violet" : "bg-secondary",
                        )}
                      >
                        {it.cycle}
                      </span>
                    </span>
                    <span className="tabular-nums">{formatMoney(it.amount, it.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </details>
        ))}
      </div>
      {(skipped.noDate > 0 || skipped.expired > 0 || skipped.unused > 0) && (
        <p className="text-xs text-muted-foreground">
          Not included:{" "}
          {[
            skipped.noDate > 0 && `${skipped.noDate} annual plan${skipped.noDate === 1 ? "" : "s"} with no renewal date`,
            skipped.expired > 0 && `${skipped.expired} expired plan${skipped.expired === 1 ? "" : "s"} (renewal date passed, auto-renew off)`,
            skipped.unused > 0 && `${skipped.unused} plan${skipped.unused === 1 ? "" : "s"} with no account on ${skipped.unused === 1 ? "it" : "them"}`,
          ]
            .filter(Boolean)
            .join(", ")}
          .
        </p>
      )}
    </section>
  );
}
