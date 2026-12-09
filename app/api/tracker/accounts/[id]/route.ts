import { NextResponse } from "next/server";
import { dbError, jsonError, logActivity, parseBody, parseId, unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { denyUnlessOnAccount } from "@/lib/tracker/permissions";
import { accountPatchBody } from "@/lib/tracker/schemas";
import { db } from "@/lib/core/supabase";
import type { AccountRow } from "@/lib/tracker/types";

const FIELD_MAP = {
  tool: "tool",
  email: "email",
  subscriptionId: "subscription_id",
  condition: "condition",
  resetWeekday: "reset_weekday",
  resetTime: "reset_time",
  notes: "notes",
  archived: "archived",
  hidden: "hidden",
} as const satisfies Record<string, keyof AccountRow>;

const norm = (k: keyof AccountRow, v: unknown) =>
  k === "reset_time" && typeof v === "string" ? v.slice(0, 5) : (v ?? null);

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    const id = parseId((await ctx.params).id);
    if (!id) return jsonError(400, "Invalid account id");
    const parsed = await parseBody(req, accountPatchBody);
    if (!parsed.ok) return parsed.res;
    const fields = parsed.data;
    if ((fields.archived !== undefined || fields.hidden !== undefined) && !actor.is_admin) {
      return jsonError(403, "Only admins can archive, hide or restore an account");
    }
    const denied = await denyUnlessOnAccount(actor, id);
    if (denied) return denied;

    const sb = db();
    const { data: current, error: loadErr } = await sb.from("accounts").select("*").eq("id", id).maybeSingle();
    if (loadErr) return dbError(loadErr, "load account");
    if (!current) return jsonError(404, "Account not found");

    const update: Partial<Record<keyof AccountRow, unknown>> = {};
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [key, col] of Object.entries(FIELD_MAP) as [keyof typeof FIELD_MAP, keyof AccountRow][]) {
      const value = fields[key];
      if (value === undefined) continue;
      const from = norm(col, current[col]);
      const to = norm(col, value);
      if (from === to) continue;
      update[col] = value;
      changes[col] = { from, to };
    }
    if (Object.keys(update).length === 0) return NextResponse.json({ ok: true, changed: 0 });

    const { error } = await sb.from("accounts").update(update).eq("id", id);
    if (error) return dbError(error, "update account");

    const keys = Object.keys(changes);
    const action =
      changes.archived !== undefined
        ? changes.archived.to
          ? "archive"
          : "unarchive"
        : keys.length === 1 && keys[0] === "hidden"
          ? changes.hidden.to
            ? "hide"
            : "unhide"
          : keys.length === 1 && keys[0] === "condition"
            ? "condition"
            : "edit";
    const logErr = await logActivity({ account_id: id, member_id: actor.id, action, details: { changes } });
    if (logErr) return dbError(logErr, "log edit account");
    return NextResponse.json({ ok: true, changed: keys.length });
  } catch (err) {
    return unexpected(err, "PATCH account");
  }
}

/**
 * Delete an account for good (admins only). Its assignments, requests and per-account history go
 * with it; one line stays in the activity log saying who deleted what. Archive is the reversible way.
 */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const actor = auth.actor.member;
    if (!actor.is_admin) return jsonError(403, "Only admins can delete an account");
    const id = parseId((await ctx.params).id);
    if (!id) return jsonError(400, "Invalid account id");

    const sb = db();
    const { data: removed, error } = await sb.from("accounts").delete().eq("id", id).select("email, tool");
    if (error) return dbError(error, "delete account");
    if ((removed ?? []).length === 0) return jsonError(404, "Account not found");

    const logErr = await logActivity({
      account_id: null, // the account no longer exists
      member_id: actor.id,
      action: "delete",
      details: { email: removed![0].email, tool: removed![0].tool },
    });
    if (logErr) return dbError(logErr, "log delete account");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return unexpected(err, "DELETE account");
  }
}
