import { NextResponse } from "next/server";
import { dbError, jsonError, logActivity, parseBody, parseId, unexpected } from "@/lib/core/api";
import { requireAdmin } from "@/lib/core/auth";
import { checkMemberChange, type MemberUpdate } from "@/lib/core/members";
import { hashPassword } from "@/lib/core/password";
import { memberPatchBody } from "@/lib/core/schemas";
import { db } from "@/lib/core/supabase";

const ACCESS_DEFAULT: Partial<Record<keyof MemberUpdate, boolean>> = { can_tracker: true };

/** Admins only: rename, change sign-in email, set/clear password, switch on/off, make or remove an admin. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    const id = parseId((await ctx.params).id);
    if (!id) return jsonError(400, "Invalid member id");
    const parsed = await parseBody(req, memberPatchBody);
    if (!parsed.ok) return parsed.res;
    const { name, isActive, email, password, clearPassword, isAdmin, canTracker } = parsed.data;

    const requested: MemberUpdate = {};
    if (name !== undefined) requested.name = name;
    if (isActive !== undefined) requested.is_active = isActive;
    if (email !== undefined) requested.email = email;
    if (isAdmin !== undefined) requested.is_admin = isAdmin;
    if (canTracker !== undefined) requested.can_tracker = canTracker;
    if (Object.keys(requested).length === 0 && !password && !clearPassword) {
      return jsonError(400, "Nothing to update");
    }

    const blocked = checkMemberChange({ id: actor.id, email: auth.actor.email }, id, requested);
    if (blocked) return jsonError(400, blocked);

    const sb = db();
    const { data: before, error: loadErr } = await sb.from("members").select("*").eq("id", id).maybeSingle();
    if (loadErr) return dbError(loadErr, "load member");
    if (!before) return jsonError(404, "Member not found");

    const effectiveEmail = requested.email !== undefined ? requested.email : (before.email as string | null);
    if (password && !effectiveEmail) {
      return jsonError(400, "Member needs a sign-in email before setting a password");
    }

    const changed: MemberUpdate = {};
    for (const key of Object.keys(requested) as (keyof MemberUpdate)[]) {
      const current = (before as Record<string, unknown>)[key] ?? ACCESS_DEFAULT[key];
      if (requested[key] !== current) (changed as Record<string, unknown>)[key] = requested[key];
    }

    let data = before;
    if (Object.keys(changed).length > 0) {
      const upd = await sb.from("members").update(changed).eq("id", id).select("*").single();
      if (upd.error) return dbError(upd.error, "update member");
      data = upd.data;
    }

    if (clearPassword || (changed.email === null)) {
      const delCred = await sb.from("member_credentials").delete().eq("member_id", id);
      if (delCred.error) return dbError(delCred.error, "clear password");
    } else if (password) {
      const upCred = await sb
        .from("member_credentials")
        .upsert({ member_id: id, password_hash: hashPassword(password), updated_at: new Date().toISOString() }, { onConflict: "member_id" });
      if (upCred.error) return dbError(upCred.error, "save password");
    }

    if (Object.keys(changed).length > 0) {
      const logErr = await logActivity({
        account_id: null,
        member_id: actor.id,
        action: "member_edit",
        details: {
          member_id: id,
          member_name: data.name,
          before: Object.fromEntries(
            Object.keys(changed).map((k) => [k, (before as Record<string, unknown>)[k] ?? ACCESS_DEFAULT[k as keyof MemberUpdate] ?? null]),
          ),
          after: changed,
        },
      });
      if (logErr) return dbError(logErr, "log edit member");
    }
    return NextResponse.json(data);
  } catch (err) {
    return unexpected(err, "PATCH member");
  }
}
