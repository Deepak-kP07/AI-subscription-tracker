// Auto-assign: keep "Assigned to" on Claude accounts in step with who is really using them, from the
// automatic usage reports (app/api/tracker/usage-report). Pure — the route loads the rows and applies this.
//
//  - Add: whoever's Claude Code reports an account is put on it (two people using it → both).
//  - Remove: someone comes off an account once their Claude Code hasn't reported it for `hours`, when
//      a) it has reported this account before (they stopped, or moved to another account), or
//      b) it is reporting another account right now (they moved), even if they were put here by hand.
//    Never while the account is exhausted: nobody can use it until it resets, so quiet means nothing.
//    The clock restarts at each weekly reset, so people get `hours` to come back to it.
//    Someone just put on an account gets `hours` to start using it. People who never set up automatic
//    usage are never touched.

const HOUR = 3_600_000;

export interface Membership {
  account_id: string;
  member_id: string;
  assigned_at: string;
  /** This person's last report for this account, if any. */
  last_report_at: string | null;
}

/** What auto-assign needs to know about an account right now. */
export interface AccountState {
  /** At or over the "Exhausted at" threshold this week. */
  exhausted: boolean;
  /** When its weekly limit last reset, if known. */
  lastReset: Date | null;
}

/**
 * Claude-account memberships to remove. `lastReportByMember`: each connected person's latest report on a
 * tracked account. `accounts`: each account's state (missing = treat as not exhausted, no known reset).
 * `hours` 0 = auto-assign off.
 */
export function staleMemberships(
  memberships: Membership[],
  lastReportByMember: Map<string, string>,
  accounts: Map<string, AccountState>,
  now: Date,
  hours: number,
): Membership[] {
  if (hours <= 0) return [];
  const limit = hours * HOUR;
  const t = now.getTime();
  return memberships.filter((m) => {
    const acc = accounts.get(m.account_id);
    if (acc?.exhausted) return false; // waiting for the reset, not gone
    const since = Math.max(Date.parse(m.last_report_at ?? m.assigned_at), acc?.lastReset?.getTime() ?? 0);
    if (t - since < limit) return false; // reported here (or was put here) recently
    if (m.last_report_at) return true; // a): used it before, quiet here for `hours`
    const latest = lastReportByMember.get(m.member_id);
    return !!latest && t - Date.parse(latest) < limit; // b): busy on another account
  });
}
