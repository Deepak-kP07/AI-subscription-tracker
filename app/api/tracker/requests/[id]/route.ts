import { NextResponse } from "next/server";
import { dbError, jsonError, logActivity, parseBody, parseId, unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { db } from "@/lib/core/supabase";
import { accountRequestDecisionBody } from "@/lib/tracker/schemas";

/**
 * Decide a request. Admins approve (the move happens now, in one database transaction) or reject;
 * the person who asked can cancel their own.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    const id = parseId((await ctx.params).id);
    if (!id) return jsonError(400, "Invalid request id");
    const parsed = await parseBody(req, accountRequestDecisionBody);
    if (!parsed.ok) return parsed.res;
    const { action } = parsed.data;
    const sb = db();

    const { data: request, error: loadErr } = await sb.from("account_requests").select("*").eq("id", id).maybeSingle();
    if (loadErr) return dbError(loadErr, "load request");
    if (!request) return jsonError(404, "Request not found");
    if (action === "cancel" ? request.member_id !== actor.id && !actor.is_admin : !actor.is_admin) {
      return jsonError(403, action === "cancel" ? "You can only cancel your own request" : "Only admins can approve or reject requests");
    }

    // Claim it first, so two admins clicking at once cannot both act on it.
    const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : "cancelled";
    const { data: claimed, error: claimErr } = await sb
      .from("account_requests")
      .update({ status, decided_by: actor.id, decided_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "pending")
      .select("id");
    if (claimErr) return dbError(claimErr, "decide request");
    if ((claimed ?? []).length === 0) return jsonError(409, "This request was already handled");

    if (action === "approve") {
      const { error: moveErr } = await sb.rpc("reassign_member", {
        p_from: request.from_account_id,
        p_to: request.to_account_id,
        p_member: request.member_id,
        p_actor: actor.id,
        p_remove_old: request.from_account_id ? request.remove_from_old : false,
        p_mark_old_full: request.from_account_id ? request.mark_old_full : false,
      });
      if (moveErr) {
        // The move failed: put the request back so it can be tried again.
        await sb.from("account_requests").update({ status: "pending", decided_by: null, decided_at: null }).eq("id", id);
        return dbError(moveErr, "approve request");
      }
    }

    const { data: who } = await sb.from("members").select("name").eq("id", request.member_id).maybeSingle();
    const logErr = await logActivity({
      account_id: request.to_account_id,
      member_id: actor.id,
      action: `request_${action}`,
      details: { member_id: request.member_id, member_name: who?.name ?? null },
    });
    if (logErr) return dbError(logErr, "log request decision");
    return NextResponse.json({ ok: true, status });
  } catch (err) {
    return unexpected(err, "POST /api/tracker/requests/[id]");
  }
}
