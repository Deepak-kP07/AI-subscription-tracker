import { NextResponse } from "next/server";
import { dbError, jsonError, logActivity, parseBody, unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { accountCreateBody } from "@/lib/tracker/schemas";
import { db } from "@/lib/core/supabase";

export async function POST(req: Request) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    if (!actor.is_admin) return jsonError(403, "Only admins can add accounts");
    const parsed = await parseBody(req, accountCreateBody);
    if (!parsed.ok) return parsed.res;
    const b = parsed.data;

    const { data, error } = await db()
      .from("accounts")
      .insert({
        tool: b.tool,
        email: b.email,
        subscription_id: b.subscriptionId,
        condition: b.condition,
        reset_weekday: b.resetWeekday,
        reset_time: b.resetTime,
        notes: b.notes,
      })
      .select("id")
      .single();
    if (error) return dbError(error, "create account");

    const logErr = await logActivity({
      account_id: data.id,
      member_id: actor.id,
      action: "create",
      details: { tool: b.tool, email: b.email },
    });
    if (logErr) return dbError(logErr, "log create account");
    return NextResponse.json({ ok: true, id: data.id }, { status: 201 });
  } catch (err) {
    return unexpected(err, "POST /api/accounts");
  }
}
