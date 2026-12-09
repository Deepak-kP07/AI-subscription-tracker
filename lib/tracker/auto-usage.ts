import "server-only";
import { randomBytes } from "node:crypto";
import { logActivity } from "@/lib/core/api";
import { db } from "@/lib/core/supabase";
import { staleMemberships, type AccountState, type Membership } from "@/lib/tracker/auto-assign";
import { usageInfo } from "@/lib/tracker/compute";
import type { AutoUsageStatus } from "@/lib/tracker/types";

type DbErr = { message: string };
const fail = (what: string, error: DbErr) => Object.assign(new Error(what), { dbErr: error });

/** People who are on a Claude account now, or were ever assigned one (from the activity log). */
export async function claudeMemberIds(): Promise<Set<string>> {
  const sb = db();
  const [now, past] = await Promise.all([
    sb.from("account_members").select("member_id, accounts!inner(tool)").eq("accounts.tool", "claude"),
    sb.from("activity_log").select("details, accounts!inner(tool)").eq("action", "assign").eq("accounts.tool", "claude"),
  ]);
  if (now.error) throw fail("claude assignments", now.error);
  if (past.error) throw fail("claude assignment history", past.error);
  const ids = new Set<string>();
  for (const r of now.data ?? []) ids.add(r.member_id as string);
  for (const r of past.data ?? []) {
    const id = (r.details as Record<string, unknown> | null)?.member_id;
    if (typeof id === "string") ids.add(id);
  }
  return ids;
}

interface ReporterRow {
  member_id: string;
  last_report_at: string | null;
  last_email: string | null;
  last_account_id: string | null;
  last_via: string | null;
}

function toStatus(memberId: string, eligible: boolean, r: ReporterRow | undefined): AutoUsageStatus {
  return {
    member_id: memberId,
    eligible,
    setUp: !!r,
    connected: !!r?.last_report_at,
    lastReportAt: r?.last_report_at ?? null,
    lastEmail: r?.last_email ?? null,
    lastEmailKnown: !!r?.last_account_id,
    lastVia: r?.last_via === "job" || r?.last_via === "statusline" ? r.last_via : null,
  };
}

/** Status for the given members (all members when omitted). */
export async function autoUsageStatuses(memberIds?: string[]): Promise<AutoUsageStatus[]> {
  let q = db().from("usage_reporters").select("member_id, last_report_at, last_email, last_account_id, last_via");
  if (memberIds) q = q.in("member_id", memberIds);
  const [eligible, reporters] = await Promise.all([claudeMemberIds(), q]);
  if (reporters.error) throw fail("usage reporters", reporters.error);
  const byMember = new Map((reporters.data as ReporterRow[]).map((r) => [r.member_id, r]));
  const ids = memberIds ?? [...new Set([...eligible, ...byMember.keys()])];
  return ids.map((id) => toStatus(id, eligible.has(id), byMember.get(id)));
}

/** A member's personal status line token, made the first time they open the setup. */
export async function reporterToken(memberId: string): Promise<string> {
  const sb = db();
  const existing = await sb.from("usage_reporters").select("token").eq("member_id", memberId).maybeSingle();
  if (existing.error) throw fail("load token", existing.error);
  if (existing.data) return existing.data.token as string;
  const token = `atk_${randomBytes(24).toString("hex")}`;
  const ins = await sb.from("usage_reporters").upsert({ member_id: memberId, token }, { onConflict: "member_id", ignoreDuplicates: true });
  if (ins.error) throw fail("save token", ins.error);
  // Two tabs opening the setup at once: whichever insert won is the token.
  const again = await sb.from("usage_reporters").select("token").eq("member_id", memberId).single();
  if (again.error) throw fail("reload token", again.error);
  return again.data.token as string;
}

/** Where the status line script should send reports: the live site, even when the dialog is opened elsewhere. */
export function reportUrl(req: Request): string {
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = fwdHost || req.headers.get("host")?.split(",")[0]?.trim();
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const reqOrigin = host ? `${proto || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https")}://${host}` : new URL(req.url).origin;
  const base =
    process.env.APP_URL?.trim() ||
    process.env.RENDER_EXTERNAL_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : reqOrigin);
  return new URL("/api/tracker/usage-report", base).toString();
}

/**
 * Auto-assign after a report (see lib/tracker/auto-assign.ts): this person is on this account now, and
 * anyone whose reports show they stopped or moved comes off their old account. Logged as assign/unassign
 * with details.auto. Never fails the report: problems are only logged.
 */
export async function syncAssignments(accountId: string, memberId: string, now: Date): Promise<void> {
  const sb = db();
  try {
    const { data: s } = await sb.from("settings").select("auto_assign_hours, exhausted_pct").eq("id", 1).maybeSingle();
    const hours = (s?.auto_assign_hours as number | undefined) ?? 24;
    const exhaustedPct = (s?.exhausted_pct as number | undefined) ?? 95;
    if (hours <= 0) return;
    const at = now.toISOString();

    // 1. On this account, as of now.
    const { data: mine, error: mineErr } = await sb.from("account_members").select("member_id").eq("account_id", accountId).eq("member_id", memberId).maybeSingle();
    if (mineErr) throw fail("load membership", mineErr);
    if (mine) {
      const up = await sb.from("account_members").update({ last_report_at: at }).eq("account_id", accountId).eq("member_id", memberId);
      if (up.error) throw fail("touch membership", up.error);
    } else {
      const ins = await sb.from("account_members").insert({ account_id: accountId, member_id: memberId, assigned_at: at, last_report_at: at });
      if (ins.error && ins.error.code !== "23505") throw fail("auto-assign", ins.error);
      if (!ins.error) {
        const { data: who } = await sb.from("members").select("name").eq("id", memberId).maybeSingle();
        await logActivity({ account_id: accountId, member_id: memberId, action: "assign", details: { member_id: memberId, member_name: who?.name ?? null, auto: true } });
      }
    }

    // 2. Off accounts they've stopped using or moved away from (everyone, not just this person).
    const [rows, reporters] = await Promise.all([
      sb
        .from("account_members")
        .select("account_id, member_id, assigned_at, last_report_at, accounts!inner(tool, archived, usage_pct, usage_updated_at, next_reset_at, reset_weekday, reset_time), members(name)")
        .eq("accounts.tool", "claude")
        .eq("accounts.archived", false),
      // Only reports for accounts in the tracker: a personal Claude account says nothing about the team's.
      sb.from("usage_reporters").select("member_id, last_report_at").not("last_report_at", "is", null).not("last_account_id", "is", null),
    ]);
    if (rows.error) throw fail("load memberships", rows.error);
    if (reporters.error) throw fail("load reporters", reporters.error);
    const latest = new Map((reporters.data ?? []).map((r) => [r.member_id as string, r.last_report_at as string]));
    type Row = Membership & { members: { name: string } | null; accounts: Parameters<typeof usageInfo>[0] };
    const list = (rows.data ?? []) as unknown as Row[];
    // Exhausted this week (after any reset) → nobody is expected to use it; and when it last reset.
    const states = new Map<string, AccountState>();
    for (const r of list) {
      if (states.has(r.account_id)) continue;
      const u = usageInfo(r.accounts, now);
      states.set(r.account_id, { exhausted: u.effectiveUsage >= exhaustedPct, lastReset: u.lastReset });
    }
    for (const m of staleMemberships(list, latest, states, now, hours) as Row[]) {
      // Only if nothing changed since we looked (a report may have just touched it).
      let del = sb.from("account_members").delete().eq("account_id", m.account_id).eq("member_id", m.member_id);
      del = m.last_report_at ? del.eq("last_report_at", m.last_report_at) : del.is("last_report_at", null);
      const { data: gone, error } = await del.select("member_id");
      if (error) throw fail("auto-unassign", error);
      if (!gone?.length) continue;
      await logActivity({
        account_id: m.account_id,
        member_id: m.member_id,
        action: "unassign",
        details: { member_id: m.member_id, member_name: m.members?.name ?? null, auto: true, hours, reason: m.last_report_at ? "stopped" : "moved" },
      });
    }
  } catch (err) {
    console.error("[auto-assign]", err);
  }
}
