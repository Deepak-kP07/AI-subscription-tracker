"use client";

import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/core/admin/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useAction } from "@/lib/tracker/use-board";
import { api } from "@/lib/core/client";
import { planBody, planError, planFormFrom, type PlanForm } from "@/lib/tracker/plan-form";
import { formatMoney } from "@/lib/tracker/money";
import type { Board, Tool } from "@/lib/tracker/types";
import { PlanFields } from "@/components/tracker/plan-fields";
import { SimpleSelect } from "@/components/core/simple-select";
import { StateBadge } from "@/components/tracker/state-badge";

/**
 * PRD F7: add / edit / archive a plan (subscription).
 * Shared billing: tick every account that is on this plan. They then have one cost, one payment and
 * one renewal date, and the plan is counted once in the totals.
 */
export function SubscriptionDialog({
  board,
  subscriptionId,
  onClose,
}: {
  board: Board;
  subscriptionId: string | null;
  onClose: () => void;
}) {
  const existing = subscriptionId ? (board.subscriptions.find((s) => s.id === subscriptionId) ?? null) : null;

  const [tool, setTool] = useState<Tool>(existing?.tool ?? "claude");
  const [plan, setPlan] = useState<PlanForm>(() => planFormFrom(existing));
  const [original] = useState<Set<string>>(
    () => new Set(existing ? board.accounts.filter((a) => a.subscription_id === existing.id).map((a) => a.id) : []),
  );
  const [linked, setLinked] = useState<Set<string>>(() => new Set(original));
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only accounts of the same tool can share a plan.
  const candidates = board.accounts.filter((a) => a.tool === tool).sort((a, b) => a.email.localeCompare(b.email));
  const candidateIds = new Set(candidates.map((a) => a.id));
  const finalLinked = [...linked].filter((id) => candidateIds.has(id));
  const toAdd = finalLinked.filter((id) => !original.has(id));
  const toRemove = [...original].filter((id) => !finalLinked.includes(id));

  const setChecked = (id: string, on: boolean) =>
    setLinked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const save = useAction(
    async () => {
      const body = { tool, ...planBody(plan) };
      let id = existing?.id;
      if (existing) await api(`/api/tracker/subscriptions/${existing.id}`, { method: "PATCH", body });
      else id = (await api<{ id: string }>("/api/tracker/subscriptions", { body })).id;
      for (const accountId of toAdd) {
        await api(`/api/tracker/accounts/${accountId}`, { method: "PATCH", body: { subscriptionId: id } });
      }
      for (const accountId of toRemove) {
        await api(`/api/tracker/accounts/${accountId}`, { method: "PATCH", body: { subscriptionId: null } });
      }
    },
    {
      success: !existing
        ? toAdd.length
          ? `Plan added with ${toAdd.length} account${toAdd.length === 1 ? "" : "s"}`
          : "Subscription added"
        : toAdd.length || toRemove.length
          ? `Plan saved — ${toAdd.length} added, ${toRemove.length} removed`
          : "Subscription saved",
    },
  );
  const remove = useAction(() => api(`/api/tracker/subscriptions/${existing?.id}`, { method: "DELETE" }), { success: "Plan deleted" });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const archive = useAction(
    () => api(`/api/tracker/subscriptions/${subscriptionId}`, { method: "PATCH", body: { archived: true } }),
    { success: "Subscription archived" },
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = planError(plan);
    if (problem) return setError(problem);
    save.mutate(undefined, { onSuccess: onClose });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{existing ? "Edit subscription" : "Add subscription"}</DialogTitle>
          {existing && (
            <DialogDescription>
              {original.size} account{original.size === 1 ? "" : "s"} · {formatMoney(existing.monthlyCost, existing.currency)}
              /month
            </DialogDescription>
          )}
        </DialogHeader>
        <form id="sub-form" onSubmit={submit} className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="sub-tool">Tool</Label>
            <SimpleSelect
              id="sub-tool"
              value={tool}
              onChange={setTool}
              options={[
                { value: "claude", label: "Claude" },
                { value: "cursor", label: "Cursor" },
              ]}
            />
          </div>
          <PlanFields value={plan} onChange={setPlan} idPrefix="sub" />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </form>

        <div className="grid gap-2">
          <div>
            <div className="text-sm font-medium">
              Accounts on this plan ({finalLinked.length})
            </div>
            <p className="text-xs text-muted-foreground">
              Tick every account that shares this billing: one cost, one payment, one renewal date. The plan is counted
              once in the totals.
            </p>
          </div>
          {candidates.length === 0 ? (
            <p className="text-xs text-muted-foreground">No {tool === "claude" ? "Claude" : "Cursor"} accounts yet.</p>
          ) : (
            <ul className="max-h-52 divide-y overflow-y-auto rounded-lg border">
              {candidates.map((a) => {
                const elsewhere = a.subscription && a.subscription.id !== existing?.id ? a.subscription.plan_name : null;
                const checked = linked.has(a.id);
                // Moving the last account off another plan leaves that plan empty (and still in the totals).
                const leavesEmpty =
                  checked &&
                  !!elsewhere &&
                  !board.accounts.some((b) => b.subscription_id === a.subscription_id && !linked.has(b.id));
                return (
                  <li key={a.id}>
                    <Label className="flex items-center gap-2 px-3 py-2 font-normal">
                      <Checkbox checked={checked} onCheckedChange={(on) => setChecked(a.id, on)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{a.email}</span>
                        {elsewhere && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {checked ? "moves here from" : "now on"} {elsewhere}
                            {leavesEmpty && " — that plan will have no accounts left; archive it if you no longer pay for it"}
                          </span>
                        )}
                      </span>
                      <StateBadge state={a.state} />
                    </Label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <DialogFooter className="sm:justify-start">
          {existing ? (
            <Button
              variant="destructive"
              disabled={archive.isPending}
              onClick={() => {
                if (!confirmArchive) return setConfirmArchive(true);
                archive.mutate(undefined, { onSuccess: onClose });
              }}
            >
              {confirmArchive ? "Tap again to archive" : "Archive"}
            </Button>
          ) : null}
          {existing ? (
            <Button variant="ghost" className="text-destructive hover:text-destructive sm:mr-auto" disabled={remove.isPending} onClick={() => setConfirmDelete(true)}>
              <Trash2Icon /> Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form="sub-form" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
      {confirmDelete && existing && (
        <ConfirmDialog
          title={`Delete ${existing.plan_name}?`}
          description={`This removes the plan and its billing for good. It cannot be undone. ${original.size > 0 ? `${original.size} account${original.size === 1 ? "" : "s"} on it will stay, with no plan.` : "No account is on it."} If you might need it again, use Archive instead.`}
          confirmLabel="Delete plan"
          onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </Dialog>
  );
}
