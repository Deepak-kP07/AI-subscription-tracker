import { NextResponse } from "next/server";
import { dbError, jsonError, logActivity, parseBody, unexpected } from "@/lib/core/api";
import { requireActor, requireAdmin } from "@/lib/core/auth";
import { redactMemberEmails } from "@/lib/core/members";
import { hashPassword } from "@/lib/core/password";
import { memberCreateBody } from "@/lib/core/schemas";
import { db } from "@/lib/core/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireActor();
    if (!auth.ok) return auth.res;
    const { data, error } = await db().from("members").select("*").order("name");
    if (error) return dbError(error, "load members");
    return NextResponse.json(redactMemberEmails(data ?? [], auth.actor.member));
  } catch (err) {
    return unexpected(err, "GET /api/members");
  }
}

/** Invite/create: add a person (and optional email + password or Google email). Admins only. */
export async function POST(req: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    const parsed = await parseBody(req, memberCreateBody);
    if (!parsed.ok) return parsed.res;
    const { name, email, password, isAdmin, canTracker } = parsed.data;

    if (password && !email) {
      return jsonError(400, "Enter a sign-in email to set a password");
    }

    const sb = db();
    const { data, error } = await sb
      .from("members")
      .insert({
        name,
        email: email ?? null,
        is_admin: isAdmin ?? false,
        ...(canTracker !== undefined ? { can_tracker: canTracker } : {}),
      })
      .select("*")
      .single();
    if (error) return dbError(error, "create member");

    if (password) {
      const credErr = await sb
        .from("member_credentials")
        .upsert({ member_id: data.id, password_hash: hashPassword(password), updated_at: new Date().toISOString() }, { onConflict: "member_id" });
      if (credErr.error) return dbError(credErr.error, "save password");
    }

    const logErr = await logActivity({
      account_id: null,
      member_id: actor.id,
      action: "member_create",
      details: { member_id: data.id, member_name: name, email: email ?? null, is_admin: isAdmin ?? false },
    });
    if (logErr) return dbError(logErr, "log create member");
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return unexpected(err, "POST /api/members");
  }
}
