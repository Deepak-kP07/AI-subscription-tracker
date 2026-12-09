// Row types mirror supabase/migrations/0001_init.sql.
import type { MemberRow } from "@/lib/core/types";

// Member types belong to the shared core; re-exported so tracker code has one place to import from.
export type { AdminMember, AdminMembersResponse, MemberRow } from "@/lib/core/types";

export type Tool = "claude" | "cursor";
export type Condition = "working" | "not_working";
export type BillingCycle = "monthly" | "annual";
export type Currency = "USD" | "INR";

export const CURRENCIES: readonly Currency[] = ["USD", "INR"];
export const CURRENCY_LABEL: Record<Currency, string> = { USD: "USD ($)", INR: "INR (₹)" };

export const TOOLS: readonly Tool[] = ["claude", "cursor"];
export const TOOL_LABEL: Record<Tool, string> = { claude: "Claude", cursor: "Cursor" };


export interface SubscriptionRow {
  id: string;
  tool: Tool;
  plan_name: string;
  cost: number; // in the plan's currency
  currency: Currency;
  billing_cycle: BillingCycle;
  renewal_date: string | null; // YYYY-MM-DD
  auto_renew: boolean;
  card_name: string | null;
  pending_invoice: number; // in the plan's currency
  notes: string | null;
  archived: boolean;
  created_at: string;
}

export interface AccountRow {
  id: string;
  subscription_id: string | null;
  tool: Tool;
  email: string;
  condition: Condition;
  reset_weekday: number | null; // 0 = Sunday
  reset_time: string | null; // HH:MM[:SS], IST
  usage_pct: number;
  usage_updated_at: string | null;
  usage_updated_by: string | null;
  notes: string | null;
  archived: boolean;
  hidden: boolean; // hidden from the default view; shown by "Show all"
  created_at: string;
  usage_source: UsageSource;
  next_reset_at: string | null; // reported by Claude Code; wins over reset_weekday / reset_time
  last_report_at: string | null; // last automatic report, even if the slider was used since
  session_pct?: number | null; // Claude's 5-hour session limit, from the last automatic report (missing before drizzle/0018)
  session_resets_at?: string | null; // when that 5-hour window ends
}

/** manual = set with the slider; auto = reported by Claude Code's status line. */
export type UsageSource = "manual" | "auto";

export interface AccountMemberRow {
  account_id: string;
  member_id: string;
  assigned_at: string;
}

export interface SettingsRow {
  id: number;
  unused_window_hours: number;
  unused_max_pct: number;
  near_limit_pct: number;
  exhausted_pct: number;
  stale_days: number;
  renewal_warn_days: number;
  auto_stale_hours: number;
  auto_assign_hours: number;
}

export interface ActivityRow {
  id: number;
  account_id: string | null;
  member_id: string | null;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}

/** Everything the board is derived from. Non-archived rows only. */
export interface RawData {
  settings: SettingsRow;
  members: MemberRow[]; // includes inactive, so old names still resolve
  subscriptions: SubscriptionRow[];
  accounts: AccountRow[];
  assignments: AccountMemberRow[];
}

// ---- Derived ---------------------------------------------------------------

export type AccountState = "free" | "in_use" | "exhausted" | "not_working" | "expired";

/**
 * Renewal status, worded like the sheet's Status column.
 * expired = past the renewal date with auto-renew off; renewal_passed = past it with auto-renew on
 * (it probably renewed, but nobody has updated the date).
 */
export type RenewalStatus = "active" | "due_soon" | "expired" | "renewal_passed" | "no_date" | "no_plan";

export type AlertType = "unused_capacity" | "near_limit" | "expired" | "renewal_soon" | "stale" | "no_report";
export type AlertAction = "assign" | "update_usage" | "edit_account" | "edit_subscription";

export interface Alert {
  id: string;
  type: AlertType;
  target: { kind: "account" | "subscription"; id: string; label: string };
  message: string;
  action: AlertAction;
}

export interface DerivedAccount extends AccountRow {
  members: { id: string; name: string }[];
  subscription: SubscriptionRow | null;
  lastReset: string | null; // ISO
  nextReset: string | null; // ISO
  msToReset: number | null;
  effectiveUsage: number;
  autoZeroed: boolean;
  daysLeft: number | null;
  planSharedBy: number; // accounts on the same plan, this one included (0 = no plan)
  renewalStatus: RenewalStatus;
  state: AccountState;
  alerts: Alert[];
  usageUpdatedByName: string | null;
}

export interface DerivedSubscription extends SubscriptionRow {
  daysLeft: number | null;
  renewalStatus: RenewalStatus;
  monthlyCost: number; // per month, in the plan's own currency
  accountIds: string[];
}

export interface Board {
  serverNow: string;
  raw: RawData;
  settings: SettingsRow;
  members: MemberRow[];
  subscriptions: DerivedSubscription[];
  accounts: DerivedAccount[];
  alerts: Alert[];
  summary: {
    freeByTool: Record<Tool, number>;
    accountsInAlert: number;
    monthlySpend: Record<Currency, number>; // per currency: dollars and rupees are never added together
  };
}


export interface ArchivedAccount {
  id: string;
  tool: Tool;
  email: string;
  planName: string | null;
}

export interface ArchivedPlan {
  id: string;
  tool: Tool;
  plan_name: string;
  cost: number;
  currency: Currency;
  billing_cycle: BillingCycle;
  renewal_date: string | null;
}

export interface ArchivedItems {
  hiddenAccounts: ArchivedAccount[];
  archivedAccounts: ArchivedAccount[];
  archivedPlans: ArchivedPlan[];
}

/** /api/board: the board plus who is asking (resolved from the Google session). */
/** An open request by a member to be put on an account. */
export interface AccountRequest {
  id: string;
  member_id: string;
  to_account_id: string;
  from_account_id: string | null;
  remove_from_old: boolean;
  mark_old_full: boolean;
  created_at: string;
}

/**
 * Whether someone's Claude Code reports usage by itself. Only people who are, or have ever been, on a
 * Claude account are `eligible`. `connected` = at least one report has arrived with their token.
 */
export interface AutoUsageStatus {
  member_id: string;
  eligible: boolean;
  setUp: boolean; // they have a personal token (opened the setup), report or not
  connected: boolean;
  lastReportAt: string | null;
  lastEmail: string | null; // the Claude account email of the last report
  lastEmailKnown: boolean; // false = that email matches no account in the tracker
  lastVia: "statusline" | "job" | null; // which mode sent the last report
}

/** `requests`: open requests — all of them for an admin, only their own for a member. */
export type BoardResponse = Board & { me: MemberRow; requests: AccountRequest[]; autoUsage: AutoUsageStatus | null };

export interface ActivityEntry extends ActivityRow {
  member_name: string | null;
  account_email: string | null;
  account_tool: Tool | null;
}
