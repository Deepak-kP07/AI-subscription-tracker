import "server-only";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { dbError, jsonError } from "@/lib/core/api";
import { googleEmailFromClaims } from "@/lib/core/auth-claims";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/core/session-cookie";
import { db } from "@/lib/core/supabase";
import { authClient } from "@/lib/core/supabase/server";
import { canUse, MODULES, type ModuleId } from "@/lib/core/modules";
import type { MemberRow } from "@/lib/core/types";

export interface Actor {
  member: MemberRow;
  email: string;
}

type Result = { ok: true; actor: Actor } | { ok: false; res: NextResponse };

/**
 * Who is making this request: either a signed-in Google account (Supabase Auth) or a signed
 * email+password session cookie whose email is on an active member.
 * The member row is looked up on every request, so deactivating a member cuts access immediately.
 */
export async function requireActor(): Promise<Result> {
  let email: string | null = null;

  // 1. Try email+password session cookie.
  const store = await cookies();
  const local = await verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (local) {
    email = local.email;
  } else {
    // 2. Try Supabase Google OAuth session.
    const supabase = await authClient();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!claims) return { ok: false, res: jsonError(401, "Sign in required") };
    email = googleEmailFromClaims(claims);
    if (!email) return { ok: false, res: jsonError(403, "Sign in with a Google account or email and password") };
  }

  const { data: member, error } = await db()
    .from("members")
    .select("id, name, email, is_admin, is_active, can_tracker, created_at")
    .eq("email", email)
    .eq("is_active", true)
    .maybeSingle();
  if (error) return { ok: false, res: dbError(error, "load actor") };
  if (!member) {
    return {
      ok: false,
      res: jsonError(403, `${email} isn't on the team list — ask an admin to add your email in the admin panel`, { email }),
    };
  }
  return { ok: true, actor: { member: member as MemberRow, email } };
}

/** Admins only: managing who can sign in. */
export async function requireAdmin(): Promise<Result> {
  const auth = await requireActor();
  if (!auth.ok) return auth;
  if (!auth.actor.member.is_admin) {
    return { ok: false, res: jsonError(403, "Only admins can manage who has access") };
  }
  return auth;
}

/** Signed in, on the team, and allowed to use this module. Admins can use every module. */
export async function requireModule(id: ModuleId): Promise<Result> {
  const auth = await requireActor();
  if (!auth.ok) return auth;
  if (!canUse(auth.actor.member, id)) {
    const label = MODULES.find((m) => m.id === id)?.label ?? "this part of the tool";
    return { ok: false, res: jsonError(403, `You don't have access to ${label} — ask an admin to switch it on for you`, { module: id }) };
  }
  return auth;
}

/** The signed-in member, or null. For pages that decide where to send someone. */
export async function currentMember(): Promise<MemberRow | null> {
  const auth = await requireActor();
  return auth.ok ? auth.actor.member : null;
}
