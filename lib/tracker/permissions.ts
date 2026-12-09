import "server-only";
import type { NextResponse } from "next/server";
import { dbError, jsonError } from "@/lib/core/api";
import { db } from "@/lib/core/supabase";

/**
 * Who may change an account (its usage, reset time, condition, notes…): admins, and the people
 * assigned to it. Returns an error response to send back, or null when the change is allowed.
 */
export async function denyUnlessOnAccount(actor: { id: string; is_admin: boolean }, accountId: string): Promise<NextResponse | null> {
  if (actor.is_admin) return null;
  const { data, error } = await db()
    .from("account_members")
    .select("member_id")
    .eq("account_id", accountId)
    .eq("member_id", actor.id)
    .limit(1);
  if (error) return dbError(error, "check account access");
  if ((data ?? []).length === 0) {
    return jsonError(403, "You can only change accounts you are assigned to — ask an admin, or use “Need more usage?”");
  }
  return null;
}

/** Only admins put people on or off accounts. Members send a request instead (POST /api/tracker/requests). */
export function denyUnlessAdmin(actor: { is_admin: boolean }): NextResponse | null {
  if (actor.is_admin) return null;
  return jsonError(403, "Only admins can assign accounts — use “Need more usage?” to request one and an admin will approve it");
}
