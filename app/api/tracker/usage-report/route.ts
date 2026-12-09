import { NextResponse } from "next/server";
import { dbError, jsonError, logActivity, parseBody, unexpected } from "@/lib/core/api";
import { db } from "@/lib/core/supabase";
import { syncAssignments } from "@/lib/tracker/auto-usage";
import { isOlderReport, movesOpenReset, usageInfo } from "@/lib/tracker/compute";
import { usageReportBody } from "@/lib/tracker/schemas";

export const dynamic = "force-dynamic";

/** Changes smaller than this update the card but are not written to the activity log. */
const LOG_MIN_CHANGE = 5;

/**
 * Claude Code's status line script reports an account's weekly usage here after each reply
 * (lib/tracker/statusline-script.ts). Open path in middleware.ts: instead of a session it carries the
 * person's own token from the setup dialog, so we know whose Claude Code sent it.
 */
export async function POST(req: Request) {
  try {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return jsonError(401, "Not allowed");
    const sb = db();
    const { data: reporter, error: tokErr } = await sb.from("usage_reporters").select("member_id").eq("token", token).maybeSingle();
    if (tokErr) return dbError(tokErr, "check token");
    if (!reporter) return jsonError(401, "Not allowed");
    const memberId = reporter.member_id as string;

    const parsed = await parseBody(req, usageReportBody);
    if (!parsed.ok) return parsed.res;
    const { email, pct, resets_at, via, exact, email_checked, session_pct, session_resets_at } = parsed.data;
    // Anthropic's number for a login Anthropic says is this email: the only report that can move the weekly reset.
    const confirmed = exact && email_checked;
    // The 5-hour session is always current, so it's saved even when the weekly number is old news.
    const session = session_pct == null ? {} : { session_pct, session_resets_at };

    const { data: acc, error } = await sb
      .from("accounts")
      .select("id, reset_weekday, reset_time, usage_pct, usage_updated_at, next_reset_at, usage_source")
      .eq("tool", "claude")
      .eq("email", email)
      .eq("archived", false)
      .maybeSingle();
    if (error) return dbError(error, "load account");

    const now = new Date().toISOString();
    // Record the report against the person even when the email isn't in the tracker: their profile says so.
    const { error: repErr } = await sb
      .from("usage_reporters")
      .update({ last_report_at: now, last_email: email, last_account_id: acc?.id ?? null, last_via: via })
      .eq("member_id", memberId);
    if (repErr) return dbError(repErr, "save reporter");
    if (!acc) return jsonError(404, "Unknown account");

    // Whoever reports an account is using it: keep "Assigned to" in step (and drop stale ones).
    await syncAssignments(acc.id, memberId, new Date(now));

    // Compare with what people saw on the card (0 after a reset), not the stored number.
    const old = usageInfo(acc, new Date(now)).effectiveUsage;
    const next = Math.round(pct);

    // A different week than the one on the board, from a report not confirmed as this account's: another
    // account's or another limit's figures (just after /login, or Claude Code's account file naming a different
    // account than its login). Nothing is saved, not even the 5-hour session.
    if (!confirmed && movesOpenReset(acc, resets_at, new Date(now))) {
      return NextResponse.json({ ok: true, ignored: "a different weekly reset than the account's (not this account's numbers)", kept: acc.usage_pct });
    }

    // Usage only goes up within a week. A Claude Code session can re-run its status line with the number
    // from its last reply (on start, or when settings change), so a lower number for the same week is old news.
    // Not for an exact report: that is Anthropic's own current number, and it also corrects a wrong high one
    // (a status line % that was a single model's weekly limit).
    if (!exact && isOlderReport(acc, next, resets_at)) {
      const { error: seenErr } = await sb.from("accounts").update({ last_report_at: now, ...session }).eq("id", acc.id);
      if (seenErr) return dbError(seenErr, "save report time");
      return NextResponse.json({ ok: true, ignored: "older than the number on the board", kept: acc.usage_pct });
    }

    const { error: upErr } = await sb
      .from("accounts")
      .update({
        usage_pct: next,
        usage_updated_at: now,
        usage_updated_by: memberId,
        usage_source: "auto",
        last_report_at: now,
        next_reset_at: resets_at,
        ...session,
      })
      .eq("id", acc.id);
    if (upErr) return dbError(upErr, "save usage report");

    if (Math.abs(next - old) >= LOG_MIN_CHANGE) {
      const logErr = await logActivity({ account_id: acc.id, member_id: memberId, action: "usage_auto", details: { old, new: next } });
      if (logErr) return dbError(logErr, "log usage report");
    }
    return NextResponse.json({ ok: true, old, new: next });
  } catch (err) {
    return unexpected(err, "POST /api/tracker/usage-report");
  }
}
