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

    const { data: removed, error } = await db()
      .from("account_members")
      .delete()
      .eq("account_id", id)
      .in("member_id", memberIds)
      .select("member_id, members(name)");
    if (error) return dbError(error, "unassign");

    const rows = (removed ?? []) as unknown as { member_id: string; members: { name: string } | null }[];
    const logErr = await logActivity(
      rows.map((r) => ({
        account_id: id,
        member_id: actor.id,
        action: "unassign",
        details: { member_id: r.member_id, member_name: r.members?.name ?? null },
      })),
    );
    if (logErr) return dbError(logErr, "log unassign");
    return NextResponse.json({ ok: true, removed: rows.length });
  } catch (err) {
    return unexpected(err, "POST unassign");
  }
}
