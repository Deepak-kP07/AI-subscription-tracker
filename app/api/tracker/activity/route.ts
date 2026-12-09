import { NextResponse } from "next/server";
import { dbError, jsonError, parseId, unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { redactActivityDetails } from "@/lib/tracker/activity";
import { db } from "@/lib/core/supabase";
import type { ActivityEntry, Tool } from "@/lib/tracker/types";

export const dynamic = "force-dynamic";

interface Joined {
  id: number;
  account_id: string | null;
  member_id: string | null;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
  members: { name: string } | null;
  accounts: { email: string; tool: Tool } | null;
}

/**
 * Newest first. Filters: accountId, memberId, actions (comma list). Paging: pass `before` (the id of the
 * last entry you have) to get the next page.
 */
export async function GET(req: Request) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const url = new URL(req.url);
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 50, 1), 200);

    let query = db()
      .from("activity_log")
      .select("id, account_id, member_id, action, details, created_at, members(name), accounts(email, tool)")
      .order("id", { ascending: false })
      .limit(limit);

    const accountParam = url.searchParams.get("accountId");
    if (accountParam) {
      const accountId = parseId(accountParam);
      if (!accountId) return jsonError(400, "Invalid accountId");
      query = query.eq("account_id", accountId);
    }
    const memberParam = url.searchParams.get("memberId");
    if (memberParam) {
      const memberId = parseId(memberParam);
      if (!memberId) return jsonError(400, "Invalid memberId");
      query = query.eq("member_id", memberId);
    }
    const actionsParam = url.searchParams.get("actions");
    if (actionsParam) {
      const actions = actionsParam.split(",").filter((a) => /^[a-z_]{1,40}$/.test(a));
      if (actions.length === 0) return jsonError(400, "Invalid actions");
      query = query.in("action", actions);
    }
    const beforeParam = url.searchParams.get("before");
    if (beforeParam) {
      const before = Number(beforeParam);
      if (!Number.isInteger(before) || before < 1) return jsonError(400, "Invalid before");
      query = query.lt("id", before);
    }

    const { data, error } = await query;
    if (error) return dbError(error, "load activity");

    const entries: ActivityEntry[] = ((data ?? []) as unknown as Joined[]).map(({ members, accounts, ...row }) => {
      const entry: ActivityEntry = {
        ...row,
        member_name: members?.name ?? null,
        account_email: accounts?.email ?? null,
        account_tool: accounts?.tool ?? null,
      };
      // Sign-in emails inside people-related entries are for admins only.
      return auth.actor.member.is_admin ? entry : redactActivityDetails(entry);
    });
    return NextResponse.json(entries, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return unexpected(err, "GET /api/activity");
  }
}
