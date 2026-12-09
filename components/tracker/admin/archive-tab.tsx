"use client";

import { ListSkeleton } from "@/components/core/states";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/tracker/use-board";
import { api } from "@/lib/core/client";
import { formatDate } from "@/lib/core/time";
import { formatMoney } from "@/lib/tracker/money";
import { TOOL_LABEL, type ArchivedAccount, type ArchivedItems, type ArchivedPlan } from "@/lib/tracker/types";

const KEY = ["admin", "archived"] as const;

/** Things that are out of the way but not gone. Bring any of them back with one click. */
export function ArchiveTab() {
  const q = useQuery({ queryKey: KEY, queryFn: () => api<ArchivedItems>("/api/tracker/admin/archived") });

  const restore = useAction(
    (v: { path: string; body: Record<string, unknown>; done: string }) => api(v.path, { method: "PATCH", body: v.body }),
    { success: (v) => v.done, invalidate: [[...KEY]] },
  );

  if (q.isPending) return <ListSkeleton rows={4} />;
  if (q.isError) return <p className="text-sm text-destructive">{q.error.message}</p>;
  const { hiddenAccounts, archivedAccounts, archivedPlans } = q.data;

  const accountRow = (a: ArchivedAccount, label: string, body: Record<string, unknown>, done: string) => (
    <li key={a.id} className="flex items-center gap-3 border-b px-4 py-2.5 text-sm last:border-0">
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{a.email}</div>
        <div className="truncate text-xs text-muted-foreground">
          {TOOL_LABEL[a.tool]}
          {a.planName ? ` · ${a.planName}` : " · no plan"}
        </div>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={restore.isPending}
        onClick={() => restore.mutate({ path: `/api/tracker/accounts/${a.id}`, body, done })}
      >
        {label}
      </Button>
    </li>
  );
  const planRow = (p: ArchivedPlan) => (
    <li key={p.id} className="flex items-center gap-3 border-b px-4 py-2.5 text-sm last:border-0">
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{p.plan_name}</div>
        <div className="truncate text-xs text-muted-foreground">
          {TOOL_LABEL[p.tool]} · {formatMoney(p.cost, p.currency)}/{p.billing_cycle === "annual" ? "yr" : "mo"}
          {p.renewal_date ? ` · renewal ${formatDate(p.renewal_date)}` : ""}
        </div>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={restore.isPending}
        onClick={() => restore.mutate({ path: `/api/tracker/subscriptions/${p.id}`, body: { archived: false }, done: `Restored ${p.plan_name}` })}
      >
        Restore
      </Button>
    </li>
  );

  const section = (title: string, help: string, items: React.ReactNode[], empty: string) => (
    <section className="grid gap-2" aria-label={title}>
      <div>
        <h2 className="text-sm font-semibold">
          {title} <span className="font-normal text-muted-foreground">({items.length})</span>
        </h2>
        <p className="text-xs text-muted-foreground">{help}</p>
      </div>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="rounded-xl border bg-card">{items}</ul>
      )}
    </section>
  );

  return (
    <div className="grid max-w-3xl gap-6">
      {section(
        "Hidden accounts",
        "Hidden with the ⋮ menu. They're kept, just out of the way. (Accounts hidden automatically for being 7+ days past renewal are not listed here; fix the plan's renewal date instead.)",
        hiddenAccounts.map((a) => accountRow(a, "Unhide", { hidden: false }, `Unhidden ${a.email}`)),
        "Nothing is hidden by hand.",
      )}
      {section(
        "Archived accounts",
        "Removed from the board. Restoring puts the account back, on its old plan.",
        archivedAccounts.map((a) => accountRow(a, "Restore", { archived: false }, `Restored ${a.email}`)),
        "No archived accounts.",
      )}
      {section(
        "Archived plans",
        "Plans you archived. Restoring one brings its cost and renewal date back into Billing.",
        archivedPlans.map(planRow),
        "No archived plans.",
      )}
    </div>
  );
}
