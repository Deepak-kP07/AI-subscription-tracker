// The AI Account Tracker's tables. Owned by Drizzle: edit here, then `npm run db:generate`.
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  foreignKey,
} from "drizzle-orm/pg-core";
import { members } from "@/lib/core/db/schema";

const createdAt = () => timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull();
const at = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });

export const toolName = pgEnum("tool_name", ["claude", "cursor"]);
export const accountCondition = pgEnum("account_condition", ["working", "not_working"]);
export const billingCycle = pgEnum("billing_cycle", ["monthly", "annual"]);
export const currencyCode = pgEnum("currency_code", ["USD", "INR"]);

/** A plan / billing. Several accounts can share one (e.g. a 7-seat team plan). */
export const subscriptions = pgTable("subscriptions", {
  id: uuid().defaultRandom().primaryKey(),
  tool: toolName().notNull(),
  planName: text("plan_name").notNull(),
  cost: numeric({ precision: 10, scale: 2 }).default(sql`0`).notNull(), // in the plan's currency
  billingCycle: billingCycle("billing_cycle").default("monthly").notNull(),
  renewalDate: date("renewal_date"),
  autoRenew: boolean("auto_renew").default(false).notNull(),
  cardName: text("card_name"),
  pendingInvoice: numeric("pending_invoice", { precision: 10, scale: 2 }).default(sql`0`).notNull(),
  notes: text(),
  archived: boolean().default(false).notNull(),
  createdAt: createdAt(),
  currency: currencyCode().default("USD").notNull(),
}).enableRLS();

export const accounts = pgTable(
  "accounts",
  {
    id: uuid().defaultRandom().primaryKey(),
    subscriptionId: uuid("subscription_id"),
    tool: toolName().notNull(),
    email: text().notNull(),
    condition: accountCondition().default("working").notNull(),
    resetWeekday: smallint("reset_weekday"), // 0 = Sunday, IST
    resetTime: time("reset_time"), // IST
    usagePct: smallint("usage_pct").default(0).notNull(),
    usageUpdatedAt: at("usage_updated_at"),
    usageUpdatedBy: uuid("usage_updated_by"),
    notes: text(),
    archived: boolean().default(false).notNull(),
    createdAt: createdAt(),
    hidden: boolean().default(false).notNull(),
    usageSource: text("usage_source").default("manual").notNull(), // 'auto' = reported by Claude Code's status line
    nextResetAt: at("next_reset_at"), // reported by Claude Code; wins over reset_weekday / reset_time
    lastReportAt: at("last_report_at"), // last automatic report, whatever the source is now
    sessionPct: smallint("session_pct"), // Claude's 5-hour session limit, from the last automatic report
    sessionResetsAt: at("session_resets_at"), // when that 5-hour window ends (after it, the session is back to 0)
  },
  (t) => [
    foreignKey({ name: "accounts_subscription_id_fkey", columns: [t.subscriptionId], foreignColumns: [subscriptions.id] }).onDelete(
      "set null",
    ),
    foreignKey({ name: "accounts_usage_updated_by_fkey", columns: [t.usageUpdatedBy], foreignColumns: [members.id] }),
    unique("accounts_tool_email_key").on(t.tool, t.email),
    check("accounts_reset_weekday_check", sql`(${t.resetWeekday} >= 0) AND (${t.resetWeekday} <= 6)`),
    check("accounts_usage_pct_check", sql`(${t.usagePct} >= 0) AND (${t.usagePct} <= 100)`),
    check("accounts_session_pct_check", sql`(${t.sessionPct} >= 0) AND (${t.sessionPct} <= 100)`),
    check("accounts_usage_source_check", sql`${t.usageSource} = ANY (ARRAY['manual'::text, 'auto'::text])`),
  ],
).enableRLS();

export const accountMembers = pgTable(
  "account_members",
  {
    accountId: uuid("account_id").notNull(),
    memberId: uuid("member_id").notNull(),
    assignedAt: at("assigned_at").defaultNow().notNull(),
    /** When this person's Claude Code last reported usage for this account (auto-assign, lib/tracker/auto-assign.ts). */
    lastReportAt: at("last_report_at"),
  },
  (t) => [
    foreignKey({ name: "account_members_account_id_fkey", columns: [t.accountId], foreignColumns: [accounts.id] }).onDelete("cascade"),
    foreignKey({ name: "account_members_member_id_fkey", columns: [t.memberId], foreignColumns: [members.id] }).onDelete("cascade"),
    primaryKey({ columns: [t.accountId, t.memberId], name: "account_members_pkey" }),
  ],
).enableRLS();

/** History of tracker and team changes. Never edited. */
export const activityLog = pgTable(
  "activity_log",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    accountId: uuid("account_id"),
    memberId: uuid("member_id"),
    action: text().notNull(),
    details: jsonb().default({}).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "activity_log_account_id_fkey", columns: [t.accountId], foreignColumns: [accounts.id] }).onDelete("cascade"),
    foreignKey({ name: "activity_log_member_id_fkey", columns: [t.memberId], foreignColumns: [members.id] }),
    index("activity_log_account_id_created_at_idx").on(t.accountId, t.createdAt.desc().nullsFirst()),
    index("activity_log_created_at_idx").on(t.createdAt.desc().nullsFirst()),
  ],
).enableRLS();

/** One row (id = 1): the thresholds behind the tracker's alerts. */
export const settings = pgTable(
  "settings",
  {
    id: smallint().default(1).primaryKey(),
    unusedWindowHours: integer("unused_window_hours").default(48).notNull(),
    unusedMaxPct: integer("unused_max_pct").default(20).notNull(),
    nearLimitPct: integer("near_limit_pct").default(80).notNull(),
    exhaustedPct: integer("exhausted_pct").default(95).notNull(),
    staleDays: integer("stale_days").default(3).notNull(),
    renewalWarnDays: integer("renewal_warn_days").default(7).notNull(),
    autoStaleHours: integer("auto_stale_hours").default(24).notNull(),
    /** Keep "Assigned to" in step with Claude Code reports; unassign after this many hours without one. 0 = off. */
    autoAssignHours: integer("auto_assign_hours").default(24).notNull(),
  },
  (t) => [check("settings_id_check", sql`${t.id} = 1`)],
).enableRLS();

/** A member asking to be moved onto an account; an admin approves or rejects. */
export const accountRequests = pgTable(
  "account_requests",
  {
    id: uuid().defaultRandom().primaryKey(),
    memberId: uuid("member_id").notNull(),
    toAccountId: uuid("to_account_id").notNull(),
    fromAccountId: uuid("from_account_id"),
    removeFromOld: boolean("remove_from_old").default(true).notNull(),
    markOldFull: boolean("mark_old_full").default(false).notNull(),
    status: text().default("pending").notNull(),
    decidedBy: uuid("decided_by"),
    decidedAt: at("decided_at"),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "account_requests_member_id_fkey", columns: [t.memberId], foreignColumns: [members.id] }).onDelete("cascade"),
    foreignKey({ name: "account_requests_to_account_id_fkey", columns: [t.toAccountId], foreignColumns: [accounts.id] }).onDelete(
      "cascade",
    ),
    foreignKey({ name: "account_requests_from_account_id_fkey", columns: [t.fromAccountId], foreignColumns: [accounts.id] }).onDelete(
      "set null",
    ),
    foreignKey({ name: "account_requests_decided_by_fkey", columns: [t.decidedBy], foreignColumns: [members.id] }).onDelete("set null"),
    uniqueIndex("account_requests_one_pending")
      .on(t.memberId, t.toAccountId)
      .where(sql`${t.status} = 'pending'::text`),
    index("account_requests_status").on(t.status, t.createdAt),
    check(
      "account_requests_status_check",
      sql`${t.status} = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text])`,
    ),
  ],
).enableRLS();

/**
 * One row per person who has set up automatic usage: their personal status line token, and what their
 * Claude Code last reported. "Connected" = at least one report has arrived with their token.
 */
export const usageReporters = pgTable(
  "usage_reporters",
  {
    memberId: uuid("member_id").primaryKey(),
    token: text().notNull(),
    createdAt: createdAt(),
    lastReportAt: at("last_report_at"),
    lastEmail: text("last_email"), // the Claude account email the last report was for
    lastAccountId: uuid("last_account_id"), // null when that email matched no account
    lastVia: text("last_via"), // 'statusline' (Terminal mode) or 'job' (background mode); null = an older script
  },
  (t) => [
    foreignKey({ name: "usage_reporters_member_id_fkey", columns: [t.memberId], foreignColumns: [members.id] }).onDelete("cascade"),
    foreignKey({ name: "usage_reporters_last_account_id_fkey", columns: [t.lastAccountId], foreignColumns: [accounts.id] }).onDelete(
      "set null",
    ),
    uniqueIndex("usage_reporters_token_key").on(t.token),
  ],
).enableRLS();
