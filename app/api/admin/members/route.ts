import { NextResponse } from "next/server";
import { dbError, unexpected } from "@/lib/core/api";
import { requireAdmin } from "@/lib/core/auth";
import { db } from "@/lib/core/supabase";
import type { AdminMember, AdminMembersResponse, MemberRow } from "@/lib/core/types";

export const dynamic = "force-dynamic";

/** The people list for the admin panel, with account counts, credentials status, and sign-in times. */
export async function GET() {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.res;
    const sb = db();

    const [members, accounts, links, activity, creds] = await Promise.all([
      sb.from("members").select("*").order("name"),
      sb.from("accounts").select("id").eq("archived", false),
      sb.from("account_members").select("account_id, member_id"),
      sb.from("activity_log").select("member_id, created_at").order("id", { ascending: false }).limit(2000),
      sb.from("member_credentials").select("member_id"),
    ]);
    if (members.error) return dbError(members.error, "load members");
    for (const [what, r] of Object.entries({ accounts, links, activity, creds })) {
      if (r.error) console.error(`[admin] optional ${what} not loaded:`, r.error.message);
    }

    const signedIn = new Map<string, string>();
    try {
      const { data, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (!error) {
        for (const u of data.users) if (u.email && u.last_sign_in_at) signedIn.set(u.email.toLowerCase(), u.last_sign_in_at);
      }
    } catch (err) {
      console.error("[admin] could not read sign-in times:", err);
    }

    const liveAccounts = new Set((accounts.data ?? []).map((a) => a.id as string));
    const accountCount = new Map<string, number>();
    for (const l of links.data ?? []) {
      if (!liveAccounts.has(l.account_id as string)) continue;
      accountCount.set(l.member_id as string, (accountCount.get(l.member_id as string) ?? 0) + 1);
    }
    const lastChange = new Map<string, string>();
    for (const row of activity.data ?? []) {
      const id = row.member_id as string | null;
      if (id && !lastChange.has(id)) lastChange.set(id, row.created_at as string);
    }
    const hasPassword = new Set((creds.data ?? []).map((c) => c.member_id as string));

    const out: AdminMember[] = ((members.data ?? []) as MemberRow[]).map((m) => {
      const lastSignInAt = m.email ? (signedIn.get(m.email.toLowerCase()) ?? null) : null;
      return {
        ...m,
        accountCount: accountCount.get(m.id) ?? 0,
        lastChangeAt: lastChange.get(m.id) ?? null,
        lastSignInAt,
        hasSignedIn: lastSignInAt !== null,
        hasPassword: hasPassword.has(m.id),
      };
    });

    const me = auth.actor.member;
    const body: AdminMembersResponse = { me: { id: me.id, name: me.name, email: auth.actor.email }, members: out };
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return unexpected(err, "GET /api/admin/members");
  }
}
