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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/lib/tracker/use-board";
import { useBoardUI } from "@/components/tracker/board-ui";
import { api } from "@/lib/core/client";
import { planBody, planError, planFormFrom, samePlan, type PlanForm } from "@/lib/tracker/plan-form";
import { WEEKDAYS_LONG } from "@/lib/core/time";
import { TOOL_LABEL, type Board, type Condition, type Tool } from "@/lib/tracker/types";
import { cn } from "@/lib/utils";
import { PlanFields } from "@/components/tracker/plan-fields";
import { SimpleSelect } from "@/components/core/simple-select";
import { TimePicker } from "@/components/core/time-picker";

const NEW_SUB = "__new";
const NO_SUB = "__none";

type Tab = "account" | "plan";

/**
 * PRD F4 + F7: add / edit / archive an account, and its plan, in one place.
 * "Account" = login details, reset schedule, who is on it. "Plan & billing" = cost, renewal date, etc.
 * Save writes both.
 */
export function AccountDialog({
  board,
  accountId,
  initialTool,
  onClose,
}: {
  board: Board;
  accountId: string | null;
  initialTool?: Tool;
  onClose: () => void;
}) {
  const { isAdmin } = useBoardUI();
  const existing = accountId ? (board.accounts.find((a) => a.id === accountId) ?? null) : null;

  const [tab, setTab] = useState<Tab>("account");
  const [tool, setTool] = useState<Tool>(existing?.tool ?? initialTool ?? "claude");
  const [email, setEmail] = useState(existing?.email ?? "");
  const [subId, setSubId] = useState<string>(existing?.subscription_id ?? NO_SUB);
  const [condition, setCondition] = useState<Condition>(existing?.condition ?? "working");
  const [weekday, setWeekday] = useState<string>(existing?.reset_weekday != null ? String(existing.reset_weekday) : "none");
  const [time, setTime] = useState(existing?.reset_time?.slice(0, 5) ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [memberIds, setMemberIds] = useState<string[]>(existing?.members.map((m) => m.id) ?? []);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initialSub = board.subscriptions.find((s) => s.id === existing?.subscription_id) ?? null;
  const [plan, setPlan] = useState<PlanForm>(() => planFormFrom(initialSub));

  const selectedSub = board.subscriptions.find((s) => s.id === subId) ?? null;
  const planChanged = !!selectedSub && !samePlan(plan, planFormFrom(selectedSub));
  const sharedWith = selectedSub
    ? board.accounts.filter((a) => a.subscription_id === selectedSub.id && a.id !== accountId).length
    : 0;
  const subsForTool = board.subscriptions.filter((s) => s.tool === tool);
  const activeMembers = board.members.filter((m) => m.is_active || memberIds.includes(m.id));

  const choosePlan = (id: string) => {
    setSubId(id);
    setError(null);
    const sub = board.subscriptions.find((s) => s.id === id);
    if (sub) setPlan(planFormFrom(sub));
    else if (id === NEW_SUB) setPlan({ ...planFormFrom(null), planName: email.trim() ? `${TOOL_LABEL[tool]} — ${email.trim()}` : "" });
  };

  const save = useAction(
    async () => {
      let subscriptionId: string | null = subId === NO_SUB ? null : subId;
      if (subId === NEW_SUB) {
        const created = await api<{ id: string }>("/api/tracker/subscriptions", { body: { tool, ...planBody(plan) } });
        subscriptionId = created.id;
      } else if (selectedSub && planChanged) {
        await api(`/api/tracker/subscriptions/${selectedSub.id}`, { method: "PATCH", body: planBody(plan) });
      }
      const fields = {
        tool,
        email,
        subscriptionId,
        condition,
        resetWeekday: weekday === "none" ? null : Number(weekday),
        resetTime: weekday === "none" || !time ? null : time,
        notes: notes || null,
      };
      let id = accountId;
      if (id) {
        await api(`/api/tracker/accounts/${id}`, { method: "PATCH", body: fields });
      } else {
        id = (await api<{ id: string }>("/api/tracker/accounts", { body: fields })).id;
      }
      const before = new Set(existing?.members.map((m) => m.id) ?? []);
      const added = memberIds.filter((m) => !before.has(m));
      const removed = [...before].filter((m) => !memberIds.includes(m));
      if (added.length) await api(`/api/tracker/accounts/${id}/assign`, { body: { memberIds: added } });
      if (removed.length) await api(`/api/tracker/accounts/${id}/unassign`, { body: { memberIds: removed } });
    },
    { success: accountId ? (planChanged ? "Account and plan saved" : "Account saved") : "Account added" },
  );

  const archive = useAction(
    () => api(`/api/tracker/accounts/${accountId}`, { method: "PATCH", body: { archived: true } }),
    { success: "Account archived" },
  );

  const remove = useAction(() => api(`/api/tracker/accounts/${accountId}`, { method: "DELETE" }), { success: "Account deleted" });
  const [confirmDelete, setConfirmDelete] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // Validate everything, and jump to the tab the problem is on.
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setTab("account");
      return setError("Enter a valid email");
    }
    if (weekday !== "none" && !time) {
      setTab("account");
      return setError("Pick a reset time, or set the weekday to none");
    }
    if (subId === NEW_SUB || planChanged) {
      const problem = planError(plan);
      if (problem) {
        setTab("plan");
        return setError(problem);
      }
    }
    save.mutate(undefined, { onSuccess: onClose });
  };

  const toggleMember = (id: string, on: boolean) =>
    setMemberIds((list) => (on ? [...new Set([...list, id])] : list.filter((m) => m !== id)));

  const tabButton = (value: Tab, label: string, dot = false) => (
    <button
      type="button"
      role="tab"
      id={`acc-tab-${value}`}
      aria-selected={tab === value}
      aria-controls="acc-panel"
      onClick={() => setTab(value)}
      className={cn(
        "relative rounded-md px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        tab === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
      {dot && <span className="ml-1.5 inline-block size-1.5 rounded-full bg-warning align-middle" title="Unsaved plan changes" />}
    </button>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{existing ? "Edit account" : "Add account"}</DialogTitle>
          {existing && <DialogDescription>{existing.email}</DialogDescription>}
        </DialogHeader>

        {isAdmin && (
          <div role="tablist" aria-label="What to edit" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
            {tabButton("account", "Account")}
            {tabButton("plan", "Plan & billing", planChanged || subId === NEW_SUB)}
          </div>
        )}

        <form onSubmit={submit} className="grid gap-4" id="account-form" role="tabpanel" aria-labelledby={`acc-tab-${tab}`}>
          {tab === "account" || !isAdmin ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="acc-tool">Tool</Label>
                  <SimpleSelect
                    id="acc-tool"
                    value={tool}
                    onChange={(t) => {
                      setTool(t);
                      if (subId !== NEW_SUB && !board.subscriptions.some((s) => s.id === subId && s.tool === t)) {
                        setSubId(NO_SUB);
                        setPlan(planFormFrom(null));
                      }
                    }}
                    options={[
                      { value: "claude", label: "Claude" },
                      { value: "cursor", label: "Cursor" },
                    ]}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="acc-cond">Condition</Label>
                  <SimpleSelect
                    id="acc-cond"
                    value={condition}
                    onChange={setCondition}
                    options={[
                      { value: "working", label: "Working" },
                      { value: "not_working", label: "Not working" },
                    ]}
                  />
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="acc-email">Email</Label>
                <Input
                  id="acc-email"
                  type="email"
                  autoComplete="off"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="claude7@example.com"
                  required
                />
              </div>

              <fieldset className="grid gap-1.5">
                <legend className="mb-1.5 text-sm font-medium">Weekly reset (IST)</legend>
                <div className="grid grid-cols-2 gap-3">
                  <SimpleSelect
                    ariaLabel="Reset weekday"
                    value={weekday}
                    onChange={setWeekday}
                    options={[
                      { value: "none", label: "No reset" },
                      ...WEEKDAYS_LONG.map((d, i) => ({ value: String(i), label: d })),
                    ]}
                  />
                  <TimePicker value={time} onChange={setTime} disabled={weekday === "none"} placeholder={weekday === "none" ? "Choose a weekday first" : "Pick a time"} />
                </div>
                <p className="text-xs text-muted-foreground">Match what the tool&apos;s usage page shows, e.g. Monday 12:30 AM.</p>
              </fieldset>

              <fieldset className="grid gap-1.5">
                <legend className="mb-1.5 text-sm font-medium">Assigned to</legend>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
                  {activeMembers.map((m) => (
                    <Label key={m.id} className="flex items-center gap-2 font-normal">
                      <Checkbox
                        checked={memberIds.includes(m.id)}
                        disabled={!isAdmin}
                        onCheckedChange={(on) => toggleMember(m.id, on)}
                      />
                      {m.name}
                    </Label>
                  ))}
                </div>
              </fieldset>

              {isAdmin && (
                <div className="grid gap-1.5">
                  <Label htmlFor="acc-notes">Notes</Label>
                  <Textarea id="acc-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
                </div>
              )}
            </>
          ) : (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="acc-sub">Plan</Label>
                <SimpleSelect
                  id="acc-sub"
                  value={subId}
                  onChange={choosePlan}
                  options={[
                    { value: NO_SUB, label: "None" },
                    ...subsForTool.map((s) => {
                      const n = board.accounts.filter((a) => a.subscription_id === s.id).length;
                      return { value: s.id, label: n > 1 ? `${s.plan_name} · shared by ${n}` : s.plan_name };
                    }),
                    ...(subId !== NO_SUB && subId !== NEW_SUB && !subsForTool.some((s) => s.id === subId)
                      ? [{ value: subId, label: selectedSub?.plan_name ?? "Archived / other plan" }]
                      : []),
                    { value: NEW_SUB, label: "+ New plan…" },
                  ]}
                />
                <p className="text-xs text-muted-foreground">
                  Accounts on the same plan share one billing: one cost, one payment, one renewal date.
                </p>
              </div>

              {subId === NO_SUB && (
                <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
                  No plan linked, so no cost or renewal date is tracked for this account. Pick a plan above, or choose
                  “+ New plan…” to create one.
                </p>
              )}
              {sharedWith > 0 && (
                <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">
                  This plan is shared with {sharedWith} other account{sharedWith === 1 ? "" : "s"}. Changing the cost,
                  renewal date or auto-renew here updates all of them.
                </p>
              )}
              {(selectedSub || subId === NEW_SUB) && <PlanFields value={plan} onChange={setPlan} idPrefix="acc-plan" />}
            </>
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </form>

        <DialogFooter className="sm:justify-start">
          {existing && isAdmin ? (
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
          {existing && isAdmin ? (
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
            <Button type="submit" form="account-form" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
      {confirmDelete && existing && (
        <ConfirmDialog
          title={`Delete ${existing.email}?`}
          description="This removes the account for good, with its assignments and its history. It cannot be undone. If you might need it again, use Archive instead. The plan it was on is not deleted."
          confirmLabel="Delete account"
          onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </Dialog>
  );
}
