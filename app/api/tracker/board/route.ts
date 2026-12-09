import { NextResponse } from "next/server";
import { unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { db } from "@/lib/core/supabase";
import { autoUsageStatuses } from "@/lib/tracker/auto-usage";
import { loadBoard } from "@/lib/tracker/board-data";
import { redactMemberEmails } from "@/lib/core/members";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const me = auth.actor.member;
    // Whether to nudge me to set up automatic usage. Before migration 0012 this is just missing.
    const [board, autoUsage] = await Promise.all([
      loadBoard(),
      autoUsageStatuses([me.id]).then(
        ([s]) => s,
        (err) => (console.error("[board] auto usage status not loaded:", err), null),
      ),
    ]);
    const members = redactMemberEmails(board.members, me);
    // Open account requests. Before migration 0008 the table doesn't exist: the board still loads.
    let q = db().from("account_requests").select("id, member_id, to_account_id, from_account_id, remove_from_old, mark_old_full, created_at").eq("status", "pending").order("created_at");
    if (!me.is_admin) q = q.eq("member_id", me.id);
    const pending = await q;
    if (pending.error) console.error("[board] account requests not loaded:", pending.error.message);
    const body = { ...board, members, raw: { ...board.raw, members }, me, requests: pending.error ? [] : (pending.data ?? []), autoUsage };
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return unexpected(err, "GET /api/board");
  }
}
