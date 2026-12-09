import { NextResponse } from "next/server";
import { dbError, jsonError, parseBody, parseId, unexpected } from "@/lib/core/api";
import { usageInfo } from "@/lib/tracker/compute";
import { requireModule } from "@/lib/core/auth";
import { denyUnlessOnAccount } from "@/lib/tracker/permissions";
import { usageBody } from "@/lib/tracker/schemas";
import { db } from "@/lib/core/supabase";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    const id = parseId((await ctx.params).id);
    if (!id) return jsonError(400, "Invalid account id");
    const parsed = await parseBody(req, usageBody);
    if (!parsed.ok) return parsed.res;
    const { pct } = parsed.data;
    const denied = await denyUnlessOnAccount(actor, id);
    if (denied) return denied;

    const sb = db();
    const { data: acc, error } = await sb
      .from("accounts")
      .select("reset_weekday, reset_time, usage_pct, usage_updated_at, next_reset_at")
      .eq("id", id)
      .eq("archived", false)
      .maybeSingle();
    if (error) return dbError(error, "load account");
    if (!acc) return jsonError(404, "Account not found");

    // Log the value people actually saw (0 after an auto-reset), not the stale stored one.
    const old = usageInfo(acc, new Date()).effectiveUsage;
    const { error: rpcError } = await sb.rpc("set_usage", {
      p_account: id,
      p_pct: pct,
      p_actor: actor.id,
      p_old: old,
    });
    if (rpcError) return dbError(rpcError, "set_usage");
    return NextResponse.json({ ok: true, old, new: pct });
  } catch (err) {
    return unexpected(err, "POST usage");
  }
}
