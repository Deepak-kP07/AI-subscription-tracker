import { NextResponse } from "next/server";
import { dbError, jsonError, logActivity, parseBody, parseId, unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { denyUnlessAdmin } from "@/lib/tracker/permissions";
import { assignBody } from "@/lib/tracker/schemas";
import { db } from "@/lib/core/supabase";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    const id = parseId((await ctx.params).id);
    if (!id) return jsonError(400, "Invalid account id");
    const parsed = await parseBody(req, assignBody);
    if (!parsed.ok) return parsed.res;
    const { memberIds } = parsed.data;
    const denied = denyUnlessAdmin(actor);
    if (denied) return denied;

    const sb = db();
    const { data: acc, error: accErr } = await sb
      .from("accounts")
      .select("id")
      .eq("id", id)
      .eq("archived", false)
      .maybeSingle();
    if (accErr) return dbError(accErr, "load account");
    if (!acc) return jsonError(404, "Account not found");

    const { data: inserted, error } = await sb
      .from("account_members")
      .upsert(
        memberIds.map((member_id) => ({ account_id: id, member_id })),
        { onConflict: "account_id,member_id", ignoreDuplicates: true },
      )
      .select("member_id, members(name)");
    if (error) return dbError(error, "assign");

    const rows = (inserted ?? []) as unknown as { member_id: string; members: { name: string } | null }[];
    const logErr = await logActivity(
      rows.map((r) => ({
        account_id: id,
        member_id: actor.id,
        action: "assign",
        details: { member_id: r.member_id, member_name: r.members?.name ?? null },
      })),
    );
    if (logErr) return dbError(logErr, "log assign");
    return NextResponse.json({ ok: true, added: rows.length });
  } catch (err) {
    return unexpected(err, "POST assign");
  }
}
