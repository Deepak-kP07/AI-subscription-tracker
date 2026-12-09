import { describe, expect, it } from "vitest";
import {
  myLiveAccounts,
  sessionUsage,
  DEFAULT_SETTINGS,
  accountAlerts,
  buildBoard,
  compareUseFirst,
  daysUntil,
  deriveState,
  findCandidates,
  lastResetAt,
  isLongExpiredPlan,
  isAutoHidden,
  isHiddenAccount,
  isOverdue,
  monthlyCost,
  renewalStatus,
  resetScheduleLabel,
  rollForwardReset,
  subscriptionAlerts,
  usageInfo,
  usageSourceLabel,
  withoutHidden,
} from "@/lib/tracker/compute";
import type { AccountRow, DerivedAccount, RawData, SubscriptionRow } from "@/lib/tracker/types";

// Helper: an IST wall-clock time as a Date. "2026-10-23T10:00" → 04:30Z.
const ist = (s: string) => new Date(`${s}:00+05:30`);
const iso = (d: Date | null) => d?.toISOString() ?? null;

// 2026-10-23 is a Friday.
describe("lastResetAt", () => {
  it("returns null without a schedule", () => {
    expect(lastResetAt(null, "00:30", ist("2026-10-23T10:00"))).toBeNull();
    expect(lastResetAt(1, null, ist("2026-10-23T10:00"))).toBeNull();
    expect(lastResetAt(1, "garbage", ist("2026-10-23T10:00"))).toBeNull();
  });

  it("same weekday, reset earlier today → today", () => {
    expect(iso(lastResetAt(5, "09:00:00", ist("2026-10-23T10:00")))).toBe(iso(ist("2026-10-23T09:00")));
  });

  it("same weekday, reset later today → a week ago", () => {
    expect(iso(lastResetAt(5, "11:30", ist("2026-10-23T10:00")))).toBe(iso(ist("2026-10-16T11:30")));
  });

  it("exactly at the reset time counts as reset", () => {
    expect(iso(lastResetAt(5, "10:00", ist("2026-10-23T10:00")))).toBe(iso(ist("2026-10-23T10:00")));
  });

  it("Mon 00:30 IST crosses midnight in UTC (Sun 19:00Z)", () => {
    const r = lastResetAt(1, "00:30", ist("2026-10-23T10:00"));
    expect(iso(r)).toBe("2026-10-18T19:00:00.000Z"); // Mon 19 Oct 00:30 IST
  });

  it("when UTC date and IST date differ (IST just after midnight)", () => {
    // Sat 24 Oct 00:15 IST = Fri 23 Oct 18:45Z. Reset Sat 00:10 IST was 5 minutes ago.
    const now = ist("2026-10-24T00:15");
    expect(iso(lastResetAt(6, "00:10", now))).toBe(iso(ist("2026-10-24T00:10")));
    expect(iso(lastResetAt(6, "00:20", now))).toBe(iso(ist("2026-10-17T00:20")));
  });

  it("week boundary: Saturday now, Sunday reset → last Sunday", () => {
    expect(iso(lastResetAt(0, "23:00", ist("2026-10-24T20:00")))).toBe(iso(ist("2026-10-18T23:00")));
  });

  it("month/year boundary", () => {
    // Fri 1 Jan 2027 08:00 IST, reset Wed 11:30 → Wed 30 Dec 2026
    expect(iso(lastResetAt(3, "11:30", ist("2027-01-01T08:00")))).toBe(iso(ist("2026-12-30T11:30")));
  });

  it("is independent of the host timezone (always computed in IST)", () => {
    const r = lastResetAt(5, "00:00", ist("2026-10-23T00:00"));
    expect(iso(r)).toBe("2026-10-22T18:30:00.000Z");
  });
});

const baseAccount: AccountRow = {
  id: "a1",
  subscription_id: null,
  tool: "claude",
  email: "claude@example.com",
  condition: "working",
  reset_weekday: 1,
  reset_time: "00:30:00",
  usage_pct: 60,
  usage_updated_at: null,
  usage_updated_by: null,
  notes: null,
  archived: false,
  hidden: false,
  created_at: "2026-01-01T00:00:00Z",
  usage_source: "manual",
  next_reset_at: null,
  last_report_at: null,
};

describe("usageInfo / auto-zero", () => {
  const now = ist("2026-10-23T10:00"); // last reset Mon 19 Oct 00:30 IST

  it("updated after last reset → shows stored usage", () => {
    const u = usageInfo({ ...baseAccount, usage_updated_at: ist("2026-10-20T09:00").toISOString() }, now);
    expect(u.effectiveUsage).toBe(60);
    expect(u.autoZeroed).toBe(false);
    expect(iso(u.nextReset)).toBe(iso(ist("2026-10-26T00:30")));
  });

  it("updated before last reset → auto-zeroed", () => {
    const u = usageInfo({ ...baseAccount, usage_updated_at: ist("2026-10-18T23:00").toISOString() }, now);
    expect(u.effectiveUsage).toBe(0);
    expect(u.autoZeroed).toBe(true);
  });

  it("never updated with a schedule → auto-zeroed", () => {
    expect(usageInfo(baseAccount, now).autoZeroed).toBe(true);
  });

  it("no schedule → never auto-zeroed", () => {
    const u = usageInfo({ ...baseAccount, reset_weekday: null, reset_time: null }, now);
    expect(u.effectiveUsage).toBe(60);
    expect(u.autoZeroed).toBe(false);
    expect(u.nextReset).toBeNull();
  });
});

describe("usageInfo with a reset reported by Claude Code", () => {
  // Hand-entered schedule says Mon 00:30; the reported reset (Wed 28 Oct 11:30 IST) wins.
  const reported = ist("2026-10-28T11:30").toISOString();

  it("the reported reset wins over weekday / time", () => {
    const now = ist("2026-10-23T10:00");
    const u = usageInfo({ ...baseAccount, next_reset_at: reported, usage_updated_at: ist("2026-10-22T09:00").toISOString() }, now);
    expect(iso(u.nextReset)).toBe(reported);
    expect(iso(u.lastReset)).toBe(iso(ist("2026-10-21T11:30")));
    expect(u.effectiveUsage).toBe(60);
  });

  it("once the reported reset passes, usage is 0 and the next reset is a week on", () => {
    const now = ist("2026-10-28T11:30"); // exactly at the reset
    const u = usageInfo({ ...baseAccount, next_reset_at: reported, usage_updated_at: ist("2026-10-27T09:00").toISOString() }, now);
    expect(u.effectiveUsage).toBe(0);
    expect(u.autoZeroed).toBe(true);
    expect(iso(u.nextReset)).toBe(iso(ist("2026-11-04T11:30")));
  });

  it("rolls forward several weeks until the reset is in the future", () => {
    expect(iso(rollForwardReset(reported, ist("2026-11-20T08:00")))).toBe(iso(ist("2026-11-25T11:30")));
    expect(rollForwardReset(null, ist("2026-11-20T08:00"))).toBeNull();
    expect(rollForwardReset("garbage", ist("2026-11-20T08:00"))).toBeNull();
  });

  it("schedule label follows the reported reset, in IST", () => {
    const now = ist("2026-10-23T10:00");
    const u = usageInfo({ ...baseAccount, next_reset_at: reported }, now);
    expect(resetScheduleLabel({ ...baseAccount, next_reset_at: reported, nextReset: iso(u.nextReset) })).toBe("Wed 11:30 AM");
    // Without a reported reset, the hand-entered Mon 00:30 schedule is used.
    expect(resetScheduleLabel({ ...baseAccount, nextReset: null })).toBe("Mon 12:30 AM");
  });
});

describe("sessionUsage", () => {
  const now = new Date("2026-11-24T08:00:00Z");
  it("is the reported % while the 5-hour window is open", () => {
    expect(sessionUsage({ session_pct: 27, session_resets_at: "2026-11-24T09:20:00Z" }, now)).toEqual({ pct: 27, resetsAt: "2026-11-24T09:20:00Z", active: true });
  });
  it("is over (0, not started) once the window has ended", () => {
    expect(sessionUsage({ session_pct: 90, session_resets_at: "2026-11-24T07:59:00Z" }, now)).toEqual({ pct: 0, resetsAt: null, active: false });
  });
  it("is nothing when never reported", () => {
    expect(sessionUsage({ session_pct: null, session_resets_at: null }, now)).toBeNull();
    expect(sessionUsage({}, now)).toBeNull();
  });
});

describe("myLiveAccounts", () => {
  const now = new Date("2026-11-24T08:00:00Z");
  const acc = (id: string, over: Record<string, unknown>) => ({ id, tool: "claude" as const, usage_source: "auto" as const, usage_updated_by: "me", last_report_at: "2026-11-24T07:55:00Z", ...over });
  it("keeps Claude accounts my Claude Code reported in the last 2 hours, newest first", () => {
    const list = [
      acc("old", { last_report_at: "2026-11-24T05:59:00Z" }),
      acc("a", { last_report_at: "2026-11-24T07:00:00Z" }),
      acc("b", {}),
      acc("someone", { usage_updated_by: "other" }),
      acc("manual", { usage_source: "manual" }),
      acc("cursor", { tool: "cursor" }),
    ];
    expect(myLiveAccounts(list as never[], "me", now).map((a: { id: string }) => a.id)).toEqual(["b", "a"]);
    expect(myLiveAccounts(list as never[], null, now)).toEqual([]);
  });
});

describe("usageSourceLabel", () => {
  const rel = () => "12m ago";
  it("auto / manual with a name / never", () => {
    expect(usageSourceLabel({ usage_source: "auto", usage_updated_at: "x", usageUpdatedByName: null }, rel)).toBe("Auto · 12m ago");
    expect(usageSourceLabel({ usage_source: "auto", usage_updated_at: "x", usageUpdatedByName: "Deepak" }, rel)).toBe("Auto · Deepak · 12m ago");
    expect(usageSourceLabel({ usage_source: "manual", usage_updated_at: "x", usageUpdatedByName: "Komal" }, rel)).toBe("Manual · Komal · 12m ago");
    expect(usageSourceLabel({ usage_source: "manual", usage_updated_at: "x", usageUpdatedByName: null }, rel)).toBe("Manual · 12m ago");
    expect(usageSourceLabel({ usage_source: "manual", usage_updated_at: null, usageUpdatedByName: null }, rel)).toBe("Usage never updated");
  });
});

describe("deriveState precedence", () => {
  const s = DEFAULT_SETTINGS;
  const base = { expired: false, condition: "working" as const, effectiveUsage: 10, memberCount: 0, settings: s };
  it("expired beats everything", () => {
    expect(deriveState({ ...base, expired: true, condition: "not_working", effectiveUsage: 100, memberCount: 2 })).toBe(
      "expired",
    );
  });
  it("not working beats exhausted", () => {
    expect(deriveState({ ...base, condition: "not_working", effectiveUsage: 100 })).toBe("not_working");
  });
  it("exhausted at ≥95 beats in use", () => {
    expect(deriveState({ ...base, effectiveUsage: 95, memberCount: 1 })).toBe("exhausted");
    expect(deriveState({ ...base, effectiveUsage: 94, memberCount: 1 })).toBe("in_use");
  });
  it("free when nothing else", () => {
    expect(deriveState(base)).toBe("free");
  });
});

const sub = (over: Partial<SubscriptionRow> = {}): SubscriptionRow => ({
  id: "s1",
  tool: "claude",
  plan_name: "Claude Team (7 seats)",
  cost: 147,
  currency: "USD",
  billing_cycle: "monthly",
  renewal_date: "2026-11-04",
  auto_renew: false,
  card_name: null,
  pending_invoice: 0,
  notes: null,
  archived: false,
  created_at: "2026-01-01T00:00:00Z",
  ...over,
});

describe("daysUntil / monthlyCost", () => {
  it("counts IST calendar days", () => {
    expect(daysUntil("2026-10-23", ist("2026-10-23T23:59"))).toBe(0);
    expect(daysUntil("2026-10-24", ist("2026-10-23T23:59"))).toBe(1);
    // 23 Oct 19:00Z is already 24 Oct in IST
    expect(daysUntil("2026-10-24", new Date("2026-10-23T19:00:00Z"))).toBe(0);
    expect(daysUntil("2026-10-20", ist("2026-10-23T10:00"))).toBe(-3);
    expect(daysUntil(null, ist("2026-10-23T10:00"))).toBeNull();
  });
  it("annual ÷ 12", () => {
    expect(monthlyCost({ cost: 240, billing_cycle: "annual" })).toBe(20);
    expect(monthlyCost({ cost: 147, billing_cycle: "monthly" })).toBe(147);
  });
});

describe("accountAlerts", () => {
  const s = DEFAULT_SETTINGS;

  it("unused capacity: reset within 48h and <20% used", () => {
    // Next reset Mon 26 Oct 00:30 IST; now Sat 24 Oct 17:30 IST → 31h left.
    const now = ist("2026-10-24T17:30");
    const acc = { ...baseAccount, usage_pct: 10, usage_updated_at: ist("2026-10-24T09:00").toISOString() };
    const alerts = accountAlerts(acc, usageInfo(acc, now), false, s, now);
    expect(alerts.map((a) => a.type)).toEqual(["unused_capacity"]);
    expect(alerts[0].message).toBe("Resets in 1d 7h, only 10% used — assign someone");
  });

  it("no unused alert at exactly 20% or with >48h left", () => {
    const now = ist("2026-10-24T17:30");
    const acc20 = { ...baseAccount, usage_pct: 20, usage_updated_at: now.toISOString() };
    expect(accountAlerts(acc20, usageInfo(acc20, now), false, s, now)).toEqual([]);
    const early = ist("2026-10-23T10:00"); // ~62h left
    const acc10 = { ...baseAccount, usage_pct: 10, usage_updated_at: early.toISOString() };
    expect(accountAlerts(acc10, usageInfo(acc10, early), false, s, early)).toEqual([]);
  });

  it("auto-zeroed accounts near reset count as unused", () => {
    const now = ist("2026-10-24T17:30");
    const acc = { ...baseAccount, usage_pct: 90, usage_updated_at: ist("2026-10-17T09:00").toISOString() };
    expect(accountAlerts(acc, usageInfo(acc, now), false, s, now).map((a) => a.type)).toEqual(["unused_capacity"]);
  });

  it("near limit at ≥80", () => {
    const now = ist("2026-10-20T10:00");
    const acc79 = { ...baseAccount, usage_pct: 79, usage_updated_at: now.toISOString() };
    expect(accountAlerts(acc79, usageInfo(acc79, now), false, s, now)).toEqual([]);
    const acc80 = { ...acc79, usage_pct: 80 };
    expect(accountAlerts(acc80, usageInfo(acc80, now), false, s, now).map((a) => a.type)).toEqual(["near_limit"]);
  });

  it("stale after 3 days without a reset in between", () => {
    const acc = { ...baseAccount, reset_weekday: null, reset_time: null, usage_pct: 50 };
    const updated = ist("2026-10-20T10:00").toISOString();
    const t = (s2: string) => accountAlerts({ ...acc, usage_updated_at: updated }, usageInfo({ ...acc, usage_updated_at: updated }, ist(s2)), false, s, ist(s2));
    expect(t("2026-10-23T09:59")).toEqual([]);
    expect(t("2026-10-23T10:00").map((a) => a.type)).toEqual(["stale"]);
  });

  describe("no recent report", () => {
    const reportedAt = ist("2026-10-20T10:00").toISOString();
    const acc = { ...baseAccount, reset_weekday: null, reset_time: null, usage_pct: 50, usage_updated_at: reportedAt, last_report_at: reportedAt };
    const types = (a: AccountRow, at: string, members = 1) => accountAlerts(a, usageInfo(a, ist(at)), false, s, ist(at), members).map((x) => x.type);

    it("fires after 24 h without a report, on a Claude account with someone on it", () => {
      expect(types(acc, "2026-10-21T09:59")).toEqual([]);
      expect(types(acc, "2026-10-21T10:00")).toEqual(["no_report"]);
      const [alert] = accountAlerts(acc, usageInfo(acc, ist("2026-10-21T16:00")), false, s, ist("2026-10-21T16:00"), 1);
      expect(alert.message).toBe("No report for 1d 6h — open Claude Code on this account and type hi");
    });

    it("not for accounts that never reported, nobody is on, or Cursor", () => {
      expect(types({ ...acc, last_report_at: null }, "2026-10-21T10:00")).toEqual([]);
      expect(types(acc, "2026-10-21T10:00", 0)).toEqual([]);
      expect(types({ ...acc, tool: "cursor" }, "2026-10-21T10:00")).toEqual([]);
    });

    it("replaces the stale alert, and follows the hours setting", () => {
      expect(types(acc, "2026-10-24T10:00")).toEqual(["no_report"]);
      const at = ist("2026-10-20T15:00");
      expect(accountAlerts(acc, usageInfo(acc, at), false, { ...s, auto_stale_hours: 5 }, at, 1).map((x) => x.type)).toEqual(["no_report"]);
    });
  });

  it("no usage alerts for not-working or expired accounts", () => {
    const now = ist("2026-10-24T17:30");
    const acc = { ...baseAccount, usage_pct: 5, usage_updated_at: now.toISOString() };
    expect(accountAlerts({ ...acc, condition: "not_working" }, usageInfo(acc, now), false, s, now)).toEqual([]);
    expect(accountAlerts(acc, usageInfo(acc, now), true, s, now)).toEqual([]);
  });
});

describe("subscriptionAlerts", () => {
  const s = DEFAULT_SETTINGS;
  const now = ist("2026-10-23T10:00");
  it("renewal within 7 days", () => {
    expect(subscriptionAlerts(sub({ renewal_date: "2026-10-30" }), s, now).map((a) => a.type)).toEqual(["renewal_soon"]);
    expect(subscriptionAlerts(sub({ renewal_date: "2026-10-31" }), s, now)).toEqual([]);
  });
  it("expired when passed and auto-renew off", () => {
    expect(subscriptionAlerts(sub({ renewal_date: "2026-10-22" }), s, now).map((a) => a.type)).toEqual(["expired"]);
  });
  it("passed with auto-renew → reminder to update the date, not expired", () => {
    const a = subscriptionAlerts(sub({ renewal_date: "2026-10-22", auto_renew: true }), s, now);
    expect(a.map((x) => x.type)).toEqual(["renewal_soon"]);
  });
  it("no renewal date → no alert", () => {
    expect(subscriptionAlerts(sub({ renewal_date: null }), s, now)).toEqual([]);
  });
});

describe("buildBoard + findCandidates", () => {
  const now = ist("2026-10-23T10:00");
  const fresh = now.toISOString();
  const mk = (id: string, over: Partial<AccountRow>): AccountRow => ({
    ...baseAccount,
    id,
    email: `${id}@example.com`,
    usage_updated_at: fresh,
    ...over,
  });
  const raw: RawData = {
    settings: DEFAULT_SETTINGS,
    members: [
      { id: "m1", name: "Komal", email: null, is_admin: false, is_active: true, created_at: fresh },
      { id: "m2", name: "Deepak", email: null, is_admin: false, is_active: true, created_at: fresh },
    ],
    subscriptions: [
      sub({ id: "team", renewal_date: "2026-11-04" }),
      sub({ id: "old", plan_name: "Old", renewal_date: "2026-10-01" }),
      sub({ id: "yearly", tool: "cursor", plan_name: "Cursor yearly", cost: 240, billing_cycle: "annual", renewal_date: null }),
    ],
    accounts: [
      mk("inuse40", { subscription_id: "team", usage_pct: 40 }),
      mk("inuse10", { subscription_id: "team", usage_pct: 10 }),
      mk("free30", { subscription_id: "team", usage_pct: 30 }),
      mk("free5", { subscription_id: "team", usage_pct: 5 }),
      mk("full", { subscription_id: "team", usage_pct: 100 }),
      mk("broken", { subscription_id: "team", condition: "not_working" }),
      mk("expired", { subscription_id: "old" }),
      mk("cursor1", { tool: "cursor", subscription_id: "yearly", usage_pct: 0 }),
    ],
    assignments: [
      { account_id: "inuse40", member_id: "m1", assigned_at: fresh },
      { account_id: "inuse10", member_id: "m2", assigned_at: fresh },
      { account_id: "full", member_id: "m1", assigned_at: fresh },
    ],
  };
  const board = buildBoard(raw, now);
  const byId = Object.fromEntries(board.accounts.map((a) => [a.id, a]));

  it("derives states", () => {
    expect(byId.inuse40.state).toBe("in_use");
    expect(byId.free5.state).toBe("free");
    expect(byId.full.state).toBe("exhausted");
    expect(byId.broken.state).toBe("not_working");
    expect(byId.expired.state).toBe("expired");
    expect(byId.inuse40.members).toEqual([{ id: "m1", name: "Komal" }]);
  });

  it("pins overdue accounts first, then alerts, then by state", () => {
    expect(board.accounts[0].id).toBe("expired"); // past its renewal date: always on top
    expect(board.accounts[1].id).toBe("full"); // then accounts with an alert (near limit)
    expect(byId.expired.renewalStatus).toBe("expired");
    expect(byId.inuse40.renewalStatus).toBe("active");
  });

  it("summary: free per tool, monthly spend", () => {
    expect(board.summary.freeByTool).toEqual({ claude: 2, cursor: 1 });
    expect(board.summary.monthlySpend).toEqual({ USD: 147 + 147 + 20, INR: 0 });
    // full (near limit) + expired account (subscription alert)
    expect(board.summary.accountsInAlert).toBe(2);
  });

  it("candidates: free by lowest usage, then in use by lowest usage, excluding mine", () => {
    expect(findCandidates(board.accounts, "claude", null).map((a) => a.id)).toEqual([
      "free5",
      "free30",
      "inuse10",
      "inuse40",
    ]);
    expect(findCandidates(board.accounts, "claude", "m1").map((a) => a.id)).toEqual(["free5", "free30", "inuse10"]);
    expect(findCandidates(board.accounts, null, null).map((a) => a.id)[0]).toBe("cursor1");
  });
});

describe("renewalStatus", () => {
  const now = ist("2026-11-11T10:00");
  const at = (renewal_date: string | null, auto_renew = false) => sub({ renewal_date, auto_renew });
  it("no plan / no date", () => {
    expect(renewalStatus(null, now, 7)).toBe("no_plan");
    expect(renewalStatus(at(null), now, 7)).toBe("no_date");
  });
  it("past the date: expired without auto-renew, renewal_passed with it", () => {
    expect(renewalStatus(at("2026-11-10"), now, 7)).toBe("expired");
    expect(renewalStatus(at("2026-11-10", true), now, 7)).toBe("renewal_passed");
    expect(renewalStatus(at("2026-06-14"), now, 7)).toBe("expired");
  });
  it("due soon is inclusive of today and of the warning window", () => {
    expect(renewalStatus(at("2026-11-11"), now, 7)).toBe("due_soon");
    expect(renewalStatus(at("2026-11-18"), now, 7)).toBe("due_soon");
    expect(renewalStatus(at("2026-11-19"), now, 7)).toBe("active");
  });
  it("follows the configured warning days", () => {
    expect(renewalStatus(at("2026-11-19"), now, 30)).toBe("due_soon");
  });
  it("only expired and renewal_passed count as overdue", () => {
    expect(["active", "due_soon", "expired", "renewal_passed", "no_date", "no_plan"].filter((s) => isOverdue(s as never))).toEqual([
      "expired",
      "renewal_passed",
    ]);
  });
});

describe("hiding long-expired accounts", () => {
  const now = ist("2026-11-11T10:00");
  const fresh = now.toISOString();
  const mkSub = (id: string, daysAgo: number, auto = false) =>
    sub({ id, plan_name: id, renewal_date: new Date(now.getTime() - daysAgo * 86400000).toISOString().slice(0, 10), auto_renew: auto });
  const mkAcc = (id: string, subscription_id: string | null): AccountRow => ({
    ...baseAccount, id, email: `${id}@x.com`, subscription_id, usage_updated_at: fresh, reset_weekday: null, reset_time: null,
  });
  const raw: RawData = {
    settings: DEFAULT_SETTINGS,
    members: [],
    subscriptions: [
      mkSub("old140", 140),
      mkSub("seven", 7),
      mkSub("eight", 8),
      mkSub("autoOld", 30, true),
      mkSub("autoSeven", 7, true),
      mkSub("orphan", 20),
      mkSub("fine", -20),
    ],
    accounts: [
      mkAcc("a140", "old140"),
      mkAcc("a7", "seven"),
      mkAcc("a8", "eight"),
      mkAcc("aAuto", "autoOld"),
      mkAcc("aAuto7", "autoSeven"),
      mkAcc("aFine", "fine"),
      mkAcc("aNone", null),
    ],
    assignments: [],
  };
  const full = buildBoard(raw, now);
  const { board: shown, hiddenCount } = withoutHidden(full);

  it("hides plans MORE than 7 days past their renewal date, auto-renew or not", () => {
    expect(shown.accounts.map((a) => a.id).sort()).toEqual(["a7", "aAuto7", "aFine", "aNone"]);
    expect(hiddenCount).toBe(3); // a140, a8, aAuto
    const byId = Object.fromEntries(full.subscriptions.map((s) => [s.id, s]));
    expect(isLongExpiredPlan(byId.seven)).toBe(false); // exactly 7 days: still shown
    expect(isLongExpiredPlan(byId.eight)).toBe(true);
    expect(isLongExpiredPlan(byId.autoOld)).toBe(true); // auto-renew does not exempt it
    expect(isLongExpiredPlan(byId.autoSeven)).toBe(false); // exactly 7 days: still shown
  });

  it("drops their alerts (even for a plan with no accounts) and recomputes the in-alert count", () => {
    const ids = shown.alerts.map((a) => a.target.id);
    expect(ids).not.toContain("old140");
    expect(ids).not.toContain("eight");
    expect(ids).not.toContain("orphan");
    expect(ids).toContain("seven"); // expired 7d ago: still alerting
    expect(ids).not.toContain("autoOld");
    expect(ids).toContain("autoSeven");
    expect(full.summary.accountsInAlert).toBe(5); // a140, a7, a8, aAuto, aAuto7
    expect(shown.summary.accountsInAlert).toBe(2); // a7, aAuto7
  });

  it("returns the board unchanged when nothing qualifies", () => {
    const clean = buildBoard({ ...raw, subscriptions: [mkSub("fine", -20), mkSub("autoSeven", 7, true)], accounts: [mkAcc("aFine", "fine")] }, now);
    const { board, hiddenCount: n } = withoutHidden(clean);
    expect(n).toBe(0);
    expect(board).toBe(clean);
  });

  it("keeps every plan, so the Billing tab still lists them", () => {
    expect(shown.subscriptions).toHaveLength(7);
  });

  it("counts how many of the hidden accounts someone is using", () => {
    const dinesh = { id: "m1", name: "Dinesh", email: null, is_admin: false, is_active: true, created_at: fresh };
    const b = buildBoard(
      { ...raw, members: [dinesh], assignments: [{ account_id: "aAuto", member_id: "m1", assigned_at: fresh }] },
      now,
    );
    const r = withoutHidden(b);
    expect(r.hiddenCount).toBe(3);
    expect(r.hiddenInUse).toBe(1); // aAuto is auto-renew, 30 days past its date, and Dinesh is on it
  });
});

describe("currencies and shared plans", () => {
  const now = ist("2026-11-11T10:00");
  const fresh = now.toISOString();
  const acct = (id: string, over: Partial<AccountRow>): AccountRow => ({
    ...baseAccount,
    id,
    email: `${id}@x.com`,
    usage_updated_at: fresh,
    reset_weekday: null,
    reset_time: null,
    ...over,
  });
  const raw: RawData = {
    settings: DEFAULT_SETTINGS,
    members: [],
    subscriptions: [
      sub({ id: "team", plan_name: "Team", cost: 147 }),
      sub({ id: "inr", plan_name: "Cursor INR", tool: "cursor", cost: 1700, currency: "INR" }),
      sub({ id: "inrYear", plan_name: "INR yearly", tool: "cursor", cost: 12000, currency: "INR", billing_cycle: "annual" }),
    ],
    accounts: [
      acct("t1", { subscription_id: "team" }),
      acct("t2", { subscription_id: "team" }),
      acct("t3", { subscription_id: "team" }),
      acct("c1", { tool: "cursor", subscription_id: "inr" }),
      acct("lone", { subscription_id: null }),
    ],
    assignments: [],
  };
  const board = buildBoard(raw, now);

  it("totals each currency on its own; a shared plan is counted once", () => {
    // $147 once (not x3); rupees: 1,700 + 12,000/12 = 2,700. Never added together.
    expect(board.summary.monthlySpend).toEqual({ USD: 147, INR: 2700 });
  });

  it("a plan's monthly cost stays in its own currency", () => {
    const byId = Object.fromEntries(board.subscriptions.map((s) => [s.id, s]));
    expect(byId.inr.monthlyCost).toBe(1700);
    expect(byId.inrYear.monthlyCost).toBe(1000);
    expect(byId.inrYear.currency).toBe("INR");
  });

  it("counts how many accounts share each account's plan", () => {
    const byId = Object.fromEntries(board.accounts.map((a) => [a.id, a]));
    expect(byId.t1.planSharedBy).toBe(3);
    expect(byId.t3.planSharedBy).toBe(3);
    expect(byId.c1.planSharedBy).toBe(1);
    expect(byId.lone.planSharedBy).toBe(0);
  });
});

describe("plan renewal status", () => {
  const now = ist("2026-11-11T10:00");
  const mk = (id: string, daysAgo: number, auto = false) =>
    sub({ id, plan_name: id, renewal_date: new Date(now.getTime() - daysAgo * 86400000).toISOString().slice(0, 10), auto_renew: auto });
  const board = buildBoard(
    {
      settings: { ...DEFAULT_SETTINGS, renewal_warn_days: 5 },
      members: [],
      subscriptions: [mk("expired", 3), mk("passed", 3, true), mk("in5", -5), mk("in6", -6)],
      accounts: [],
      assignments: [],
    },
    now,
  );
  const by = Object.fromEntries(board.subscriptions.map((s) => [s.id, s.renewalStatus]));
  it("attaches a status to every plan, using the configured warning days", () => {
    expect(by).toEqual({ expired: "expired", passed: "renewal_passed", in5: "due_soon", in6: "active" });
  });
});

describe("hiding accounts by hand", () => {
  const now = ist("2026-11-11T10:00");
  const fresh = now.toISOString();
  const mkAcc = (id: string, over: Partial<AccountRow> = {}): AccountRow => ({
    ...baseAccount, id, email: `${id}@x.com`, usage_updated_at: fresh, reset_weekday: null, reset_time: null, ...over,
  });
  const dinesh = { id: "m1", name: "Dinesh", email: null, is_admin: false, is_active: true, created_at: fresh };
  const raw: RawData = {
    settings: DEFAULT_SETTINGS,
    members: [dinesh],
    subscriptions: [sub({ id: "old", plan_name: "old", renewal_date: "2026-06-01", auto_renew: false })],
    accounts: [
      mkAcc("free1"),
      mkAcc("hiddenFree", { hidden: true }),
      mkAcc("hiddenUsed", { hidden: true }),
      mkAcc("old1", { subscription_id: "old" }),
      mkAcc("free2", { tool: "cursor" }),
    ],
    assignments: [{ account_id: "hiddenUsed", member_id: "m1", assigned_at: fresh }],
  };
  const full = buildBoard(raw, now);
  const r = withoutHidden(full);

  it("takes manually hidden accounts, and automatically hidden ones, out of the default view", () => {
    expect(r.board.accounts.map((a) => a.id).sort()).toEqual(["free1", "free2"]);
    expect(r.hiddenCount).toBe(3);
    expect(r.hiddenInUse).toBe(1); // hiddenUsed has Dinesh on it
  });

  it("recomputes the free counts, so hidden accounts are not counted as free", () => {
    expect(full.summary.freeByTool).toEqual({ claude: 2, cursor: 1 }); // free1, hiddenFree / free2
    expect(r.board.summary.freeByTool).toEqual({ claude: 1, cursor: 1 });
  });

  it("is never offered by Find a replacement", () => {
    const ids = findCandidates(full.accounts, "claude", null).map((a) => a.id);
    expect(ids).toContain("free1");
    expect(ids).not.toContain("hiddenFree");
    expect(ids).not.toContain("hiddenUsed");
  });

  it("tells the two kinds of hiding apart", () => {
    const byId = Object.fromEntries(full.accounts.map((a) => [a.id, a]));
    expect(isAutoHidden(byId.old1)).toBe(true);
    expect(isAutoHidden(byId.hiddenFree)).toBe(false);
    expect(isHiddenAccount(byId.hiddenFree)).toBe(true);
    expect(isHiddenAccount(byId.free1)).toBe(false);
  });
});

describe("compareUseFirst", () => {
  const acc = (email: string, state: DerivedAccount["state"], daysLeft: number | null, effectiveUsage: number) =>
    ({ email, tool: "claude", state, daysLeft, effectiveUsage }) as DerivedAccount;

  it("puts usable accounts first, soonest plan end first, then most limit left; exhausted and broken last", () => {
    const list = [
      acc("expired@x", "expired", -3, 0),
      acc("exhausted@x", "exhausted", 1, 100),
      acc("late@x", "free", 20, 0),
      acc("nodate@x", "free", null, 0),
      acc("soon-busy@x", "in_use", 2, 70),
      acc("soon-light@x", "free", 2, 10),
      acc("passed@x", "in_use", -1, 5),
      acc("broken@x", "not_working", 0, 0),
    ];
    expect([...list].sort(compareUseFirst).map((a) => a.email)).toEqual([
      "soon-light@x",
      "soon-busy@x",
      "late@x",
      "nodate@x",
      "passed@x",
      "exhausted@x",
      "broken@x",
      "expired@x",
    ]);
  });
});
