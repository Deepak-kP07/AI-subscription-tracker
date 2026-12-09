import { NextResponse } from "next/server";
import { dbError, unexpected } from "@/lib/core/api";
import { requireAdmin } from "@/lib/core/auth";
import { db } from "@/lib/core/supabase";
import type { ArchivedAccount, ArchivedItems, ArchivedPlan, Currency, Tool } from "@/lib/tracker/types";

export const dynamic = "force-dynamic";

interface AccountRowLite {
  id: string;
  tool: Tool;
  email: string;
  subscription_id: string | null;
}

/** Things that are out of the way but not gone: hidden accounts, archived accounts, archived plans. */
export async function GET() {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.res;
    const sb = db();

    const [archived, plans, archivedPlans] = await Promise.all([
      sb.from("accounts").select("id, tool, email, subscription_id").eq("archived", true).order("email"),
      sb.from("subscriptions").select("id, plan_name"),
      sb.from("subscriptions").select("*").eq("archived", true).order("plan_name"),
    ]);
    for (const [what, r] of Object.entries({ archived, plans, archivedPlans })) {
      if (r.error) return dbError(r.error, `load ${what}`);
    }
    // Before migration 0006 there is no `hidden` column; then nothing is hidden.
    const hidden = await sb
      .from("accounts")
      .select("id, tool, email, subscription_id")
      .eq("hidden", true)
      .eq("archived", false)
      .order("email");

    const planName = new Map((plans.data ?? []).map((p) => [p.id as string, p.plan_name as string]));
    const toAccount = (a: AccountRowLite): ArchivedAccount => ({
      id: a.id,
      tool: a.tool,
      email: a.email,
      planName: a.subscription_id ? (planName.get(a.subscription_id) ?? null) : null,
    });

    const body: ArchivedItems = {
      hiddenAccounts: hidden.error ? [] : ((hidden.data ?? []) as AccountRowLite[]).map(toAccount),
      archivedAccounts: ((archived.data ?? []) as AccountRowLite[]).map(toAccount),
      archivedPlans: (archivedPlans.data ?? []).map(
        (p: Record<string, unknown>): ArchivedPlan => ({
          id: p.id as string,
          tool: p.tool as Tool,
          plan_name: p.plan_name as string,
          // before migration 0004 the column was cost_usd and every plan was in dollars
          cost: Number(p.cost ?? p.cost_usd ?? 0),
          currency: ((p.currency as Currency | undefined) ?? "USD") as Currency,
          billing_cycle: p.billing_cycle as ArchivedPlan["billing_cycle"],
          renewal_date: (p.renewal_date as string | null) ?? null,
        }),
      ),
    };
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return unexpected(err, "GET /api/admin/archived");
  }
}
