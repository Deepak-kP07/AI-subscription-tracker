import { NextResponse } from "next/server";
import { dbError, parseBody, unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { denyUnlessAdmin } from "@/lib/tracker/permissions";
import { reassignBody } from "@/lib/tracker/schemas";
import { db } from "@/lib/core/supabase";

/** Atomic move in one Postgres function (see migration: reassign_member). */
export async function POST(req: Request) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    const parsed = await parseBody(req, reassignBody);
    if (!parsed.ok) return parsed.res;
    const b = parsed.data;
    const denied = denyUnlessAdmin(actor);
    if (denied) return denied;
    const { error } = await db().rpc("reassign_member", {
      p_from: b.fromAccountId,
      p_to: b.toAccountId,
      p_member: b.memberId,
      p_actor: actor.id,
      p_remove_old: b.removeFromOld,
      p_mark_old_full: b.markOldFull,
    });
    if (error) return dbError(error, "reassign_member");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return unexpected(err, "POST /api/reassign");
  }
}
