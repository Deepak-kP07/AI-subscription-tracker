import { NextResponse } from "next/server";
import { dbError, jsonError, logActivity, parseBody, unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { db } from "@/lib/core/supabase";
import { accountRequestBody } from "@/lib/tracker/schemas";

/** A member asks to be put on an account. Nothing changes until an admin approves it. */
export async function POST(req: Request) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    const parsed = await parseBody(req, accountRequestBody);
    if (!parsed.ok) return parsed.res;
    const b = parsed.data;
    const sb = db();

    const { data: target, error: accErr } = await sb.from("accounts").select("id, email").eq("id", b.toAccountId).eq("archived", false).maybeSingle();
    if (accErr) return dbError(accErr, "load account");
    if (!target) return jsonError(404, "Account not found");

    const { data: links, error: linkErr } = await sb.from("account_members").select("account_id").eq("member_id", actor.id);
    if (linkErr) return dbError(linkErr, "load your accounts");
    const mine = new Set((links ?? []).map((l) => l.account_id as string));
    if (mine.has(b.toAccountId)) return jsonError(400, "You are already on that account");
    // You can only ask to leave an account you are actually on.
    const from = b.fromAccountId && mine.has(b.fromAccountId) ? b.fromAccountId : null;

    const { data, error } = await sb
      .from("account_requests")
      .insert({
        member_id: actor.id,
        to_account_id: b.toAccountId,
        from_account_id: from,
        remove_from_old: from ? b.removeFromOld : false,
        mark_old_full: from ? b.markOldFull : false,
      })
      .select("id")
      .single();
    if (error) {
      if (error.code === "23505") return jsonError(409, "You have already asked for this account — an admin will look at it");
      return dbError(error, "create request");
    }

    const logErr = await logActivity({ account_id: b.toAccountId, member_id: actor.id, action: "request", details: { member_name: actor.name } });
    if (logErr) return dbError(logErr, "log request");
    return NextResponse.json({ id: data.id }, { status: 201 });
  } catch (err) {
    return unexpected(err, "POST /api/tracker/requests");
  }
}
