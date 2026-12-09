import { NextResponse } from "next/server";
import { dbError, jsonError, logActivity, parseBody, unexpected } from "@/lib/core/api";
import { requireAdmin, requireModule } from "@/lib/core/auth";
import { settingsPatchBody } from "@/lib/tracker/schemas";
import { db } from "@/lib/core/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const { data, error } = await db().from("settings").select("*").eq("id", 1).single();
    if (error) return dbError(error, "load settings");
    return NextResponse.json(data);
  } catch (err) {
    return unexpected(err, "GET /api/settings");
  }
}

/** The alert thresholds are admin-only (everyone can read them). */
export async function PATCH(req: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    const parsed = await parseBody(req, settingsPatchBody);
    if (!parsed.ok) return parsed.res;
    const update = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));
    if (Object.keys(update).length === 0) return jsonError(400, "Nothing to update");

    const { data, error } = await db().from("settings").update(update).eq("id", 1).select("*").single();
    if (error) return dbError(error, "update settings");

    const logErr = await logActivity({ account_id: null, member_id: actor.id, action: "settings", details: update });
    if (logErr) return dbError(logErr, "log settings");
    return NextResponse.json(data);
  } catch (err) {
    return unexpected(err, "PATCH /api/settings");
  }
}
