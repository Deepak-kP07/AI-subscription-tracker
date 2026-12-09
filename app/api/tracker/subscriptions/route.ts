import { NextResponse } from "next/server";
import { dbError, logActivity, parseBody, unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { jsonError as forbidden } from "@/lib/core/api";
import { subscriptionCreateBody } from "@/lib/tracker/schemas";
import { db } from "@/lib/core/supabase";

export async function POST(req: Request) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    if (!actor.is_admin) return forbidden(403, "Only admins can change plans and billing");
    const parsed = await parseBody(req, subscriptionCreateBody);
    if (!parsed.ok) return parsed.res;
    const b = parsed.data;

    const { data, error } = await db()
      .from("subscriptions")
      .insert({
        tool: b.tool,
        plan_name: b.planName,
        cost: b.cost,
        currency: b.currency,
        billing_cycle: b.billingCycle,
        renewal_date: b.renewalDate,
        auto_renew: b.autoRenew,
        card_name: b.cardName,
        pending_invoice: b.pendingInvoice,
        notes: b.notes,
      })
      .select("id")
      .single();
    if (error) return dbError(error, "create subscription");

    const logErr = await logActivity({
      account_id: null,
      member_id: actor.id,
      action: "subscription_create",
      details: { subscription_id: data.id, plan_name: b.planName },
    });
    if (logErr) return dbError(logErr, "log create subscription");
    return NextResponse.json({ ok: true, id: data.id }, { status: 201 });
  } catch (err) {
    return unexpected(err, "POST /api/subscriptions");
  }
}
