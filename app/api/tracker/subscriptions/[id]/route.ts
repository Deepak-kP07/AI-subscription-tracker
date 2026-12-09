import { NextResponse } from "next/server";
import { dbError, jsonError, logActivity, parseBody, parseId, unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { jsonError as forbidden } from "@/lib/core/api";
import { subscriptionPatchBody } from "@/lib/tracker/schemas";
import { db } from "@/lib/core/supabase";
import type { SubscriptionRow } from "@/lib/tracker/types";

const FIELD_MAP = {
  tool: "tool",
  planName: "plan_name",
  cost: "cost",
  currency: "currency",
  billingCycle: "billing_cycle",
  renewalDate: "renewal_date",
  autoRenew: "auto_renew",
  cardName: "card_name",
  pendingInvoice: "pending_invoice",
  notes: "notes",
  archived: "archived",
} as const satisfies Record<string, keyof SubscriptionRow>;

const MONEY = new Set<keyof SubscriptionRow>(["cost", "pending_invoice"]);
const norm = (k: keyof SubscriptionRow, v: unknown) => (MONEY.has(k) ? Number(v) : (v ?? null));

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    if (!actor.is_admin) return forbidden(403, "Only admins can change plans and billing");
    const id = parseId((await ctx.params).id);
    if (!id) return jsonError(400, "Invalid subscription id");
    const parsed = await parseBody(req, subscriptionPatchBody);
    if (!parsed.ok) return parsed.res;
    const fields = parsed.data;

    const sb = db();
    const { data: current, error: loadErr } = await sb.from("subscriptions").select("*").eq("id", id).maybeSingle();
    if (loadErr) return dbError(loadErr, "load subscription");
    if (!current) return jsonError(404, "Subscription not found");

    const update: Partial<Record<keyof SubscriptionRow, unknown>> = {};
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [key, col] of Object.entries(FIELD_MAP) as [keyof typeof FIELD_MAP, keyof SubscriptionRow][]) {
      const value = fields[key];
      if (value === undefined) continue;
      const from = norm(col, current[col]);
      const to = norm(col, value);
      if (from === to) continue;
      update[col] = value;
      changes[col] = { from, to };
    }
    if (Object.keys(update).length === 0) return NextResponse.json({ ok: true, changed: 0 });

    const { error } = await sb.from("subscriptions").update(update).eq("id", id);
    if (error) return dbError(error, "update subscription");

    const action =
      changes.archived !== undefined
        ? changes.archived.to
          ? "subscription_archive"
          : "subscription_unarchive"
        : "subscription_edit";
    const logErr = await logActivity({
      account_id: null,
      member_id: actor.id,
      action,
      details: { subscription_id: id, plan_name: (update.plan_name as string) ?? current.plan_name, changes },
    });
    if (logErr) return dbError(logErr, "log edit subscription");
    return NextResponse.json({ ok: true, changed: Object.keys(changes).length });
  } catch (err) {
    return unexpected(err, "PATCH subscription");
  }
}

/**
 * Delete a plan (its billing) for good (admins only). Accounts that were on it stay, with no plan.
 * Archive is the reversible way.
 */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    if (!actor.is_admin) return forbidden(403, "Only admins can delete a plan");
    const id = parseId((await ctx.params).id);
    if (!id) return jsonError(400, "Invalid subscription id");

    const sb = db();
    // The database also clears the link (on delete set null); doing it first keeps the count for the log.
    const { data: freed, error: freeErr } = await sb.from("accounts").update({ subscription_id: null }).eq("subscription_id", id).select("id");
    if (freeErr) return dbError(freeErr, "detach accounts");
    const { data: removed, error } = await sb.from("subscriptions").delete().eq("id", id).select("plan_name, cost, currency");
    if (error) return dbError(error, "delete subscription");
    if ((removed ?? []).length === 0) return jsonError(404, "Subscription not found");

    const logErr = await logActivity({
      account_id: null,
      member_id: actor.id,
      action: "subscription_delete",
      details: { plan_name: removed![0].plan_name, cost: removed![0].cost, currency: removed![0].currency, accounts: (freed ?? []).length },
    });
    if (logErr) return dbError(logErr, "log delete subscription");
    return NextResponse.json({ ok: true, accounts: (freed ?? []).length });
  } catch (err) {
    return unexpected(err, "DELETE subscription");
  }
}
