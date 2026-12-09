// Plan (subscription) form helpers shared by the Edit account and Edit subscription dialogs.
// Pure and React-free so they can be unit-tested.

import type { BillingCycle, Currency, SubscriptionRow } from "@/lib/tracker/types";

export interface PlanForm {
  planName: string;
  cost: string; // kept as text while typing
  currency: Currency;
  cycle: BillingCycle;
  renewal: string; // YYYY-MM-DD or ""
  autoRenew: boolean;
  card: string;
  pending: string;
  notes: string;
}

export function planFormFrom(
  sub?: Pick<
    SubscriptionRow,
    "plan_name" | "cost" | "currency" | "billing_cycle" | "renewal_date" | "auto_renew" | "card_name" | "pending_invoice" | "notes"
  > | null,
): PlanForm {
  return {
    planName: sub?.plan_name ?? "",
    cost: String(sub?.cost ?? 0),
    currency: sub?.currency ?? "USD",
    cycle: sub?.billing_cycle ?? "monthly",
    renewal: sub?.renewal_date ?? "",
    autoRenew: sub?.auto_renew ?? false,
    card: sub?.card_name ?? "",
    pending: String(sub?.pending_invoice ?? 0),
    notes: sub?.notes ?? "",
  };
}

/** Request body for POST/PATCH /api/subscriptions (the tool is added by the caller when creating). */
export function planBody(f: PlanForm) {
  return {
    planName: f.planName.trim(),
    cost: Number(f.cost) || 0,
    currency: f.currency,
    billingCycle: f.cycle,
    renewalDate: f.renewal || null,
    autoRenew: f.autoRenew,
    cardName: f.card.trim() || null,
    pendingInvoice: Number(f.pending) || 0,
    notes: f.notes.trim() || null,
  };
}

export function planError(f: PlanForm): string | null {
  if (!f.planName.trim()) return "Plan name is required";
  if (!Number.isFinite(Number(f.cost || 0)) || !Number.isFinite(Number(f.pending || 0))) return "Enter amounts as numbers";
  if (Number(f.cost) < 0 || Number(f.pending) < 0) return "Amounts can't be negative";
  return null;
}

export function samePlan(a: PlanForm, b: PlanForm): boolean {
  return (
    a.planName === b.planName &&
    Number(a.cost || 0) === Number(b.cost || 0) &&
    a.currency === b.currency &&
    a.cycle === b.cycle &&
    a.renewal === b.renewal &&
    a.autoRenew === b.autoRenew &&
    a.card === b.card &&
    Number(a.pending || 0) === Number(b.pending || 0) &&
    a.notes === b.notes
  );
}
