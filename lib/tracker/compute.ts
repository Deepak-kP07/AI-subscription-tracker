// Pure derivations (PRD section 2). No I/O, no Date.now(): `now` is always passed in,
// so the same code runs in API routes, in the browser (optimistic updates) and in tests.

import type {
  AccountRow,
  AccountState,
  Alert,
  AlertType,
  Board,
  Currency,
  DerivedAccount,
  DerivedSubscription,
  RawData,
  RenewalStatus,
  SettingsRow,
  SubscriptionRow,
  Tool,
} from "@/lib/tracker/types";
import { CURRENCIES } from "@/lib/tracker/types";
import {
  DAY,
  HOUR,
  IST_OFFSET_MS,
  MINUTE,
  dateOnlyMs,
  formatDate,
  formatDuration,
  formatResetSchedule,
  istDayStartMs,
  parseTimeOfDay,
} from "@/lib/core/time";

export const DEFAULT_SETTINGS: SettingsRow = {
  id: 1,
  unused_window_hours: 48,
  unused_max_pct: 20,
  near_limit_pct: 80,
  exhausted_pct: 95,
  stale_days: 3,
  renewal_warn_days: 7,
  auto_stale_hours: 24,
  auto_assign_hours: 24,
};

/** Most recent occurrence of weekday + time (IST) at or before `now`. */
export function lastResetAt(weekday: number | null, time: string | null, now: Date): Date | null {
  const minutes = parseTimeOfDay(time);
  if (weekday === null || weekday < 0 || weekday > 6 || minutes === null) return null;
  // Work in an "IST wall clock as UTC" frame, then shift back.
  const istNow = now.getTime() + IST_OFFSET_MS;
  const istWeekday = new Date(istNow).getUTCDay();
  const daysBack = (istWeekday - weekday + 7) % 7;
  let candidate = istDayStartMs(now) - daysBack * DAY + minutes * MINUTE;
  if (candidate > istNow) candidate -= 7 * DAY;
  return new Date(candidate - IST_OFFSET_MS);
}

/** Whole calendar days from today (IST) to `date`. Negative once passed. */
export function daysUntil(date: string | null, now: Date): number | null {
  const target = dateOnlyMs(date);
  if (target === null) return null;
  return Math.round((target - istDayStartMs(now)) / DAY);
}

export function monthlyCost(sub: Pick<SubscriptionRow, "cost" | "billing_cycle">): number {
  const cost = Number(sub.cost) || 0;
  return sub.billing_cycle === "annual" ? cost / 12 : cost;
}

export function renewalStatus(sub: SubscriptionRow | null, now: Date, warnDays: number): RenewalStatus {
  if (!sub) return "no_plan";
  const days = daysUntil(sub.renewal_date, now);
  if (days === null) return "no_date";
  if (days < 0) return sub.auto_renew ? "renewal_passed" : "expired";
  return days <= warnDays ? "due_soon" : "active";
}

/** Accounts whose plan expired (auto-renew off) more than this many days ago are hidden unless "Show all" is on. */
export const HIDE_EXPIRED_AFTER_DAYS = 7;

/**
 * Plans more than HIDE_EXPIRED_AFTER_DAYS days past their renewal date, whether or not auto-renew is on.
 * (An auto-renew plan with an old date may well be live and just need its date updated. That is why the
 * "Show all" switch counts how many of the hidden accounts are in use.)
 */
export function isLongExpiredPlan(sub: Pick<DerivedSubscription, "daysLeft">): boolean {
  return sub.daysLeft !== null && sub.daysLeft < -HIDE_EXPIRED_AFTER_DAYS;
}

/** Hidden by the automatic rule: the account's plan is more than HIDE_EXPIRED_AFTER_DAYS days past its renewal date. */
export function isAutoHidden(a: Pick<DerivedAccount, "subscription_id" | "daysLeft">): boolean {
  return a.subscription_id !== null && isLongExpiredPlan(a);
}

/** Hidden by someone with the Hide menu item, or by the automatic rule. */
export function isHiddenAccount(a: Pick<DerivedAccount, "hidden" | "subscription_id" | "daysLeft">): boolean {
  return a.hidden || isAutoHidden(a);
}

/**
 * The board without hidden accounts (hidden by hand, or long past renewal). Their alerts go too, and the
 * free and in-alert counts are recomputed, so the summary matches what is on screen. The Billing tab is
 * left alone.
 */
export function withoutHidden(board: Board): { board: Board; hiddenCount: number; hiddenInUse: number } {
  const hiddenAccounts = board.accounts.filter(isHiddenAccount);
  const hiddenSubs = new Set(board.subscriptions.filter(isLongExpiredPlan).map((s) => s.id));
  if (hiddenAccounts.length === 0 && hiddenSubs.size === 0) return { board, hiddenCount: 0, hiddenInUse: 0 };

  const hiddenIds = new Set(hiddenAccounts.map((a) => a.id));
  const accounts = board.accounts.filter((a) => !hiddenIds.has(a.id));
  const alerts = board.alerts.filter((a) =>
    a.target.kind === "subscription" ? !hiddenSubs.has(a.target.id) : !hiddenIds.has(a.target.id),
  );
  const alertedSubs = new Set(alerts.filter((a) => a.target.kind === "subscription").map((a) => a.target.id));
  const accountsInAlert = accounts.filter(
    (a) => a.alerts.length > 0 || (a.subscription_id !== null && alertedSubs.has(a.subscription_id)),
  ).length;
  const freeByTool: Record<Tool, number> = { claude: 0, cursor: 0 };
  for (const a of accounts) if (a.state === "free") freeByTool[a.tool] += 1;

  return {
    board: { ...board, accounts, alerts, summary: { ...board.summary, accountsInAlert, freeByTool } },
    hiddenCount: hiddenAccounts.length,
    hiddenInUse: hiddenAccounts.filter((a) => a.members.length > 0).length,
  };
}

/** Past the renewal date, one way or the other. These are pinned to the top of the board. */
export function isOverdue(status: RenewalStatus): boolean {
  return status === "expired" || status === "renewal_passed";
}

export function isExpired(sub: SubscriptionRow | null, now: Date): boolean {
  if (!sub || sub.auto_renew) return false;
  const d = daysUntil(sub.renewal_date, now);
  return d !== null && d < 0;
}

export interface UsageInfo {
  lastReset: Date | null;
  nextReset: Date | null;
  effectiveUsage: number;
  autoZeroed: boolean;
}

/** The reset Claude Code reported, rolled forward a week at a time until it is in the future. */
export function rollForwardReset(reported: string | null | undefined, now: Date): Date | null {
  if (!reported) return null;
  let next = new Date(reported).getTime();
  if (Number.isNaN(next)) return null;
  const t = now.getTime();
  if (next <= t) next += Math.ceil((t - next + 1) / (7 * DAY)) * 7 * DAY;
  return new Date(next);
}

export function usageInfo(
  account: Pick<AccountRow, "reset_weekday" | "reset_time" | "usage_pct" | "usage_updated_at"> &
    Partial<Pick<AccountRow, "next_reset_at">>,
  now: Date,
): UsageInfo {
  // A reset time reported by Claude Code wins over the hand-entered weekday and time.
  const reported = rollForwardReset(account.next_reset_at, now);
  const lastReset = reported
    ? new Date(reported.getTime() - 7 * DAY)
    : lastResetAt(account.reset_weekday, account.reset_time, now);
  const nextReset = reported ?? (lastReset ? new Date(lastReset.getTime() + 7 * DAY) : null);
  const updatedAt = account.usage_updated_at ? new Date(account.usage_updated_at).getTime() : null;
  const autoZeroed = lastReset !== null && (updatedAt === null || updatedAt < lastReset.getTime());
  return { lastReset, nextReset, effectiveUsage: autoZeroed ? 0 : account.usage_pct, autoZeroed };
}

/**
 * A report lower than the current automatic number for the same weekly window (same reset, give or take an
 * hour). Manual numbers are always replaced: the slider is a guess, the report is Claude's own figure.
 */
export function isOlderReport(
  acc: { usage_source: string; usage_pct: number; next_reset_at: string | null },
  pct: number,
  resetsAt: string | null,
): boolean {
  if (acc.usage_source !== "auto" || !acc.next_reset_at || !resetsAt || pct >= acc.usage_pct) return false;
  return Math.abs(new Date(acc.next_reset_at).getTime() - new Date(resetsAt).getTime()) < 60 * 60 * 1000;
}

/**
 * A report naming a different weekly reset while the stored one is still ahead. A weekly reset can't move before
 * it happens, so such a number is someone else's: just after /login Claude Code can still hold the previous
 * account's figures, on some plans its weekly % is a single model's limit, and Claude Code's account file can
 * name a different account than its login. The route ignores these unless the report is Anthropic's number for a
 * login Anthropic confirmed is this email.
 */
export function movesOpenReset(acc: { next_reset_at: string | null }, resetsAt: string | null, now: Date): boolean {
  if (!acc.next_reset_at) return false;
  const stored = Date.parse(acc.next_reset_at);
  if (!Number.isFinite(stored) || stored <= now.getTime()) return false;
  if (!resetsAt) return true;
  return Math.abs(stored - Date.parse(resetsAt)) >= 60 * 60 * 1000;
}

/** "Mon 12:30 am": the reported reset (in IST) when there is one, else the hand-entered schedule. */
export function resetScheduleLabel(
  a: Pick<DerivedAccount, "next_reset_at" | "nextReset" | "reset_weekday" | "reset_time">,
): string | null {
  if (a.next_reset_at && a.nextReset) {
    const ist = new Date(new Date(a.nextReset).getTime() + IST_OFFSET_MS);
    const hhmm = `${String(ist.getUTCHours()).padStart(2, "0")}:${String(ist.getUTCMinutes()).padStart(2, "0")}`;
    return formatResetSchedule(ist.getUTCDay(), hhmm);
  }
  return formatResetSchedule(a.reset_weekday, a.reset_time);
}

/**
 * Claude's 5-hour session limit from the last automatic report: its % and when the window ends. Once that time
 * has passed the session is over (back to 0 until the next message starts one). Null when never reported.
 */
export function sessionUsage(
  account: Pick<AccountRow, "session_pct" | "session_resets_at">,
  now: Date,
): { pct: number; resetsAt: string | null; active: boolean } | null {
  if (account.session_pct == null) return null;
  const ends = account.session_resets_at ? Date.parse(account.session_resets_at) : NaN;
  if (!Number.isFinite(ends) || ends <= now.getTime()) return { pct: 0, resetsAt: null, active: false };
  return { pct: account.session_pct, resetsAt: account.session_resets_at!, active: true };
}

/** How long after its last report an account still counts as "in use now" on this person's Claude Code. */
export const LIVE_REPORT_MS = 2 * 60 * 60 * 1000;

/**
 * The Claude accounts this person's own Claude Code reported recently (every profile they use), newest first:
 * the status line's "5h: 43% · Week: 37% · claude7@example.com", shown at the top of the tracker.
 */
export function myLiveAccounts<A extends Pick<DerivedAccount, "tool" | "usage_source" | "usage_updated_by" | "last_report_at">>(
  accounts: A[],
  meId: string | null,
  now: Date,
): A[] {
  if (!meId) return [];
  const t = now.getTime();
  return accounts
    .filter((a) => a.tool === "claude" && a.usage_source === "auto" && a.usage_updated_by === meId && a.last_report_at && t - Date.parse(a.last_report_at) < LIVE_REPORT_MS)
    .sort((a, b) => Date.parse(b.last_report_at!) - Date.parse(a.last_report_at!));
}

/** "Auto · Deepak · 12m ago" / "Manual · Venkatesh · 2d ago" / "Usage never updated". Auto names whose Claude Code reported. */
export function usageSourceLabel(
  account: Pick<DerivedAccount, "usage_source" | "usage_updated_at" | "usageUpdatedByName">,
  relative: (iso: string) => string,
): string {
  if (!account.usage_updated_at) return "Usage never updated";
  const when = relative(account.usage_updated_at);
  const who = account.usageUpdatedByName ? `${account.usageUpdatedByName} · ` : "";
  return `${account.usage_source === "auto" ? "Auto" : "Manual"} · ${who}${when}`;
}

export function deriveState(input: {
  expired: boolean;
  condition: AccountRow["condition"];
  effectiveUsage: number;
  memberCount: number;
  settings: SettingsRow;
}): AccountState {
  if (input.expired) return "expired";
  if (input.condition === "not_working") return "not_working";
  if (input.effectiveUsage >= input.settings.exhausted_pct) return "exhausted";
  if (input.memberCount > 0) return "in_use";
  return "free";
}

const ALERT_RANK: Record<AlertType, number> = {
  unused_capacity: 0,
  near_limit: 1,
  expired: 2,
  renewal_soon: 3,
  stale: 4,
  no_report: 4,
};

export const STATE_RANK: Record<AccountState, number> = {
  free: 0,
  in_use: 1,
  exhausted: 2,
  not_working: 3,
  expired: 4,
};

/** Usage alerts for one account. Only meaningful for working, non-expired accounts. */
export function accountAlerts(
  account: Pick<AccountRow, "id" | "email" | "condition" | "usage_updated_at"> &
    Partial<Pick<AccountRow, "tool" | "last_report_at">>,
  usage: UsageInfo,
  expired: boolean,
  settings: SettingsRow,
  now: Date,
  memberCount = 0,
): Alert[] {
  if (expired || account.condition !== "working") return [];
  const alerts: Alert[] = [];
  const target = { kind: "account" as const, id: account.id, label: account.email };
  const eff = usage.effectiveUsage;

  if (usage.nextReset) {
    const msLeft = usage.nextReset.getTime() - now.getTime();
    if (msLeft <= settings.unused_window_hours * HOUR && eff < settings.unused_max_pct) {
      alerts.push({
        id: `unused_capacity:${account.id}`,
        type: "unused_capacity",
        target,
        message: `Resets in ${formatDuration(msLeft)}, only ${eff}% used — assign someone`,
        action: "assign",
      });
    }
  }

  if (eff >= settings.near_limit_pct) {
    alerts.push({
      id: `near_limit:${account.id}`,
      type: "near_limit",
      target,
      message:
        eff >= settings.exhausted_pct
          ? `At ${eff}% — exhausted, move to another account`
          : `At ${eff}% — will need a new account soon`,
      action: "assign",
    });
  }

  // No recent report: only for Claude accounts that have reported automatically at least once,
  // so accounts still on the slider don't light up before their person sets up the status line.
  let noReport = false;
  if (account.tool === "claude" && memberCount > 0 && account.last_report_at) {
    const age = now.getTime() - new Date(account.last_report_at).getTime();
    if (age >= settings.auto_stale_hours * HOUR) {
      noReport = true;
      alerts.push({
        id: `no_report:${account.id}`,
        type: "no_report",
        target,
        message: `No report for ${formatDuration(age)} — open Claude Code on this account and type hi`,
        action: "update_usage",
      });
    }
  }

  if (!noReport && !usage.autoZeroed && account.usage_updated_at) {
    const age = now.getTime() - new Date(account.usage_updated_at).getTime();
    if (age >= settings.stale_days * DAY) {
      alerts.push({
        id: `stale:${account.id}`,
        type: "stale",
        target,
        message: `Usage not updated for ${Math.floor(age / DAY)} days`,
        action: "update_usage",
      });
    }
  }
  return alerts;
}

/** Renewal / expiry alerts are per subscription, so a 7-seat plan alerts once. */
export function subscriptionAlerts(sub: SubscriptionRow, settings: SettingsRow, now: Date): Alert[] {
  const days = daysUntil(sub.renewal_date, now);
  if (days === null) return [];
  const target = { kind: "subscription" as const, id: sub.id, label: sub.plan_name };
  if (days < 0) {
    return [
      sub.auto_renew
        ? {
            id: `renewal_soon:${sub.id}`,
            type: "renewal_soon",
            target,
            message: `Renewal date ${formatDate(sub.renewal_date)} has passed (auto-renew) — update the date`,
            action: "edit_subscription",
          }
        : {
            id: `expired:${sub.id}`,
            type: "expired",
            target,
            message: `Expired ${-days}d ago (${formatDate(sub.renewal_date)}) — renew or archive`,
            action: "edit_subscription",
          },
    ];
  }
  if (days <= settings.renewal_warn_days) {
    return [
      {
        id: `renewal_soon:${sub.id}`,
        type: "renewal_soon",
        target,
        message:
          days === 0
            ? `Renews today — check card / pending invoice`
            : `Renews in ${days}d (${formatDate(sub.renewal_date)}) — check card / pending invoice`,
        action: "edit_subscription",
      },
    ];
  }
  return [];
}

export function sortAlerts(alerts: Alert[]): Alert[] {
  return [...alerts].sort(
    (a, b) => ALERT_RANK[a.type] - ALERT_RANK[b.type] || a.target.label.localeCompare(b.target.label),
  );
}

function bestAlertRank(alerts: Alert[]): number {
  return alerts.reduce((min, a) => Math.min(min, ALERT_RANK[a.type]), Infinity);
}

/**
 * "Use first" order: the account to pick next comes first.
 * Usable accounts (Free, In use) before Exhausted, then Not working, then Expired. Among the
 * usable ones, the plan that ends soonest comes first (no date, or a date already passed, goes
 * after the dated ones), then the one with the most limit left this week.
 */
export function compareUseFirst(a: DerivedAccount, b: DerivedAccount): number {
  const group = (x: DerivedAccount) => (x.state === "free" || x.state === "in_use" ? 0 : STATE_RANK[x.state]);
  const g = group(a) - group(b);
  if (g !== 0) return g;
  const ends = (x: DerivedAccount) => (x.daysLeft !== null && x.daysLeft >= 0 ? x.daysLeft : Infinity);
  const ea = ends(a);
  const eb = ends(b);
  if (ea !== eb) return ea < eb ? -1 : 1;
  return a.effectiveUsage - b.effectiveUsage || a.tool.localeCompare(b.tool) || a.email.localeCompare(b.email);
}

/** Board order: accounts with alerts first, then Free, In use, Exhausted, Not working, Expired. */
export function compareAccounts(a: DerivedAccount, b: DerivedAccount): number {
  const aOver = isOverdue(a.renewalStatus) ? 0 : 1;
  const bOver = isOverdue(b.renewalStatus) ? 0 : 1;
  if (aOver !== bOver) return aOver - bOver;
  const aHas = a.alerts.length > 0 ? 0 : 1;
  const bHas = b.alerts.length > 0 ? 0 : 1;
  if (aHas !== bHas) return aHas - bHas;
  if (aHas === 0) {
    const r = bestAlertRank(a.alerts) - bestAlertRank(b.alerts);
    if (r !== 0) return r;
  }
  return STATE_RANK[a.state] - STATE_RANK[b.state] || a.email.localeCompare(b.email);
}

export function buildBoard(raw: RawData, now: Date): Board {
  const settings = raw.settings;
  const memberName = new Map(raw.members.map((m) => [m.id, m.name]));
  const subsById = new Map(raw.subscriptions.map((s) => [s.id, s]));
  const membersByAccount = new Map<string, { id: string; name: string }[]>();
  for (const a of raw.assignments) {
    const name = memberName.get(a.member_id);
    if (!name) continue;
    const list = membersByAccount.get(a.account_id) ?? [];
    list.push({ id: a.member_id, name });
    membersByAccount.set(a.account_id, list);
  }

  const planCount = new Map<string, number>();
  for (const a of raw.accounts) {
    if (a.subscription_id) planCount.set(a.subscription_id, (planCount.get(a.subscription_id) ?? 0) + 1);
  }

  const accounts: DerivedAccount[] = raw.accounts.map((acc) => {
    const subscription = acc.subscription_id ? (subsById.get(acc.subscription_id) ?? null) : null;
    const usage = usageInfo(acc, now);
    const members = (membersByAccount.get(acc.id) ?? []).sort((x, y) => x.name.localeCompare(y.name));
    const expired = isExpired(subscription, now);
    return {
      ...acc,
      members,
      subscription,
      lastReset: usage.lastReset?.toISOString() ?? null,
      nextReset: usage.nextReset?.toISOString() ?? null,
      msToReset: usage.nextReset ? usage.nextReset.getTime() - now.getTime() : null,
      effectiveUsage: usage.effectiveUsage,
      autoZeroed: usage.autoZeroed,
      daysLeft: subscription ? daysUntil(subscription.renewal_date, now) : null,
      planSharedBy: acc.subscription_id ? (planCount.get(acc.subscription_id) ?? 0) : 0,
      renewalStatus: renewalStatus(subscription, now, settings.renewal_warn_days),
      state: deriveState({
        expired,
        condition: acc.condition,
        effectiveUsage: usage.effectiveUsage,
        memberCount: members.length,
        settings,
      }),
      alerts: accountAlerts(acc, usage, expired, settings, now, members.length),
      usageUpdatedByName: acc.usage_updated_by ? (memberName.get(acc.usage_updated_by) ?? null) : null,
    };
  });
  accounts.sort(compareAccounts);

  const subscriptions: DerivedSubscription[] = raw.subscriptions
    .map((s) => ({
      ...s,
      daysLeft: daysUntil(s.renewal_date, now),
      renewalStatus: renewalStatus(s, now, settings.renewal_warn_days),
      monthlyCost: monthlyCost(s),
      accountIds: raw.accounts.filter((a) => a.subscription_id === s.id).map((a) => a.id),
    }))
    .sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || a.plan_name.localeCompare(b.plan_name));

  const subAlerts = raw.subscriptions.flatMap((s) => subscriptionAlerts(s, settings, now));
  const alertedSubs = new Set(subAlerts.map((a) => a.target.id));
  const alerts = sortAlerts([...accounts.flatMap((a) => a.alerts), ...subAlerts]);

  const freeByTool: Record<Tool, number> = { claude: 0, cursor: 0 };
  for (const a of accounts) if (a.state === "free") freeByTool[a.tool] += 1;

  const accountsInAlert = accounts.filter(
    (a) => a.alerts.length > 0 || (a.subscription_id !== null && alertedSubs.has(a.subscription_id)),
  ).length;

  // Dollars and rupees are totalled separately; adding them would need an exchange rate nobody keeps up to date.
  const monthlySpend: Record<Currency, number> = { USD: 0, INR: 0 };
  for (const s of raw.subscriptions) monthlySpend[s.currency] += monthlyCost(s);
  for (const c of CURRENCIES) monthlySpend[c] = Math.round(monthlySpend[c] * 100) / 100;

  return {
    serverNow: now.toISOString(),
    raw,
    settings,
    members: raw.members,
    subscriptions,
    accounts,
    alerts,
    summary: { freeByTool, accountsInAlert, monthlySpend },
  };
}

/**
 * "Find a free account": Free first, then In use by lowest usage (PRD 2.2).
 * Accounts the member is already on are left out.
 */
export function findCandidates(
  accounts: DerivedAccount[],
  tool: Tool | null,
  memberId: string | null,
): DerivedAccount[] {
  const pool = accounts.filter(
    (a) =>
      (tool === null || a.tool === tool) &&
      (a.state === "free" || a.state === "in_use") &&
      !a.hidden &&
      !(memberId && a.members.some((m) => m.id === memberId)),
  );
  const byUsage = (x: DerivedAccount, y: DerivedAccount) =>
    x.effectiveUsage - y.effectiveUsage || x.email.localeCompare(y.email);
  return [
    ...pool.filter((a) => a.state === "free").sort(byUsage),
    ...pool.filter((a) => a.state === "in_use").sort(byUsage),
  ];
}
