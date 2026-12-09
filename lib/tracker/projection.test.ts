import { describe, expect, it } from "vitest";
import { activeMonthlyTotals, isActivePlan, projectBills } from "./projection";

const plan = (o: Record<string, unknown>) =>
  ({
    id: "p",
    plan_name: "Plan",
    cost: 100,
    currency: "USD",
    billing_cycle: "monthly",
    renewal_date: "2026-11-20",
    auto_renew: true,
    pending_invoice: 0,
    archived: false,
    ...o,
  }) as Parameters<typeof projectBills>[0][number];

describe("projectBills", () => {
  it("counts every monthly plan in every month", () => {
    const r = projectBills([plan({}), plan({ id: "q", cost: 20, renewal_date: "2026-12-03" })], "2026-11-11", 2);
    expect(r.months.map((m) => [m.key, m.totals.USD])).toEqual([
      ["2026-11", 100], // q's first charge is in December
      ["2026-12", 120],
      ["2027-01", 120],
    ]);
  });
  it("counts a monthly plan for the whole month, even when its day has already passed", () => {
    const r = projectBills([plan({ renewal_date: "2026-11-03" })], "2026-11-11", 1);
    expect(r.months[0].totals.USD).toBe(100);
    expect(r.months[0].items[0].date).toBe("2026-11-03");
    expect(r.months[1].items[0].date).toBe("2026-12-03");
  });
  it("counts an annual plan only in its renewal month", () => {
    const r = projectBills([plan({ billing_cycle: "annual", cost: 1200, renewal_date: "2026-12-05" })], "2026-11-11", 13);
    expect(r.months.map((m) => m.totals.USD)).toEqual([0, 1200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1200]);
  });
  it("next month = all monthly plans + annual plans renewing that month", () => {
    const r = projectBills(
      [
        plan({ cost: 147 }),
        plan({ id: "b", cost: 20, renewal_date: "2026-11-02" }),
        plan({ id: "c", billing_cycle: "annual", cost: 192, renewal_date: "2026-12-27" }),
        plan({ id: "d", billing_cycle: "annual", cost: 500, renewal_date: "2027-02-01" }),
        plan({ id: "e", currency: "INR", cost: 1700, renewal_date: null }),
      ],
      "2026-11-11",
    );
    expect(r.months[1].key).toBe("2026-12");
    expect(r.months[1].totals).toEqual({ USD: 147 + 20 + 192, INR: 1700 });
  });
  it("includes a monthly plan with no renewal date, with no day shown", () => {
    const r = projectBills([plan({ renewal_date: null })], "2026-11-11", 0);
    expect(r.months[0].items[0]).toMatchObject({ date: null, amount: 100 });
    expect(r.skipped).toEqual({ noDate: 0, expired: 0, unused: 0 });
  });
  it("leaves out lapsed plans, annual plans with no date and archived plans, and counts them", () => {
    const r = projectBills(
      [
        plan({ renewal_date: "2026-10-01", auto_renew: false }),
        plan({ id: "n", billing_cycle: "annual", renewal_date: null }),
        plan({ id: "a", archived: true }),
      ],
      "2026-11-11",
      1,
    );
    expect(r.months.every((m) => m.items.length === 0)).toBe(true);
    expect(r.skipped).toEqual({ noDate: 1, expired: 1, unused: 0 });
  });
  it("keeps counting an auto-renew plan whose date has passed, and drops it once auto-renew is off", () => {
    const on = projectBills([plan({ renewal_date: "2026-09-30" })], "2026-11-11", 1);
    expect(on.months.map((m) => m.totals.USD)).toEqual([100, 100]);
    const off = projectBills([plan({ renewal_date: "2026-09-30", auto_renew: false })], "2026-11-11", 1);
    expect(off.months.map((m) => m.totals.USD)).toEqual([0, 0]);
    const annual = projectBills([plan({ billing_cycle: "annual", cost: 900, renewal_date: "2025-12-15" })], "2026-11-11", 1);
    expect(annual.months.map((m) => m.totals.USD)).toEqual([0, 900]);
  });
  it("leaves out a plan no account is on", () => {
    const r = projectBills([plan({ accountIds: [] }), plan({ id: "used", cost: 147, accountIds: ["a1"] })], "2026-11-11", 1);
    expect(r.months[1].totals.USD).toBe(147);
    expect(r.skipped).toEqual({ noDate: 0, expired: 0, unused: 1 });
  });
  it("clamps month-end billing days and keeps currencies apart", () => {
    const r = projectBills([plan({ renewal_date: "2026-12-31" }), plan({ id: "i", currency: "INR", cost: 2399 })], "2026-12-01", 2);
    expect(r.months.map((m) => m.items.find((x) => x.subscriptionId === "p")!.date)).toEqual(["2026-12-31", "2027-01-31", "2027-02-28"]);
    expect(r.months[0].totals).toEqual({ USD: 100, INR: 2399 });
  });
  it("adds up pending invoices", () => {
    expect(projectBills([plan({ pending_invoice: 40 })], "2026-11-11", 0).pending.USD).toBe(40);
  });
  it("says which plans are active and totals only those per month", () => {
    const today = "2026-11-11";
    expect(isActivePlan(plan({}), today)).toBe(true);
    expect(isActivePlan(plan({ renewal_date: "2026-10-01", auto_renew: false }), today)).toBe(false);
    expect(isActivePlan(plan({ accountIds: [] }), today)).toBe(false);
    expect(isActivePlan(plan({ archived: true }), today)).toBe(false);
    const totals = activeMonthlyTotals(
      [
        { ...plan({ cost: 147 }), monthlyCost: 147 },
        { ...plan({ id: "y", billing_cycle: "annual", cost: 192, renewal_date: "2027-02-27", auto_renew: false }), monthlyCost: 16 },
        { ...plan({ id: "x", renewal_date: "2026-06-26", auto_renew: false, cost: 60 }), monthlyCost: 60 },
        { ...plan({ id: "o", cost: 200, accountIds: [] }), monthlyCost: 200 },
        { ...plan({ id: "i", currency: "INR", cost: 2399 }), monthlyCost: 2399 },
      ],
      today,
    );
    expect(totals).toEqual({ USD: 163, INR: 2399 });
  });
});
