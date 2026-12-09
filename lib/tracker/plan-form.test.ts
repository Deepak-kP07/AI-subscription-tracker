import { describe, expect, it } from "vitest";
import { planBody, planError, planFormFrom, samePlan } from "@/lib/tracker/plan-form";

const sub = {
  plan_name: "Claude Team (7 seats)",
  cost: 147,
  currency: "USD" as const,
  billing_cycle: "monthly" as const,
  renewal_date: "2026-11-04",
  auto_renew: true,
  card_name: "Deepak SBI Elite",
  pending_invoice: 0,
  notes: null,
};

describe("plan form", () => {
  it("round-trips a subscription into the form and back into an API body", () => {
    const f = planFormFrom(sub);
    expect(f).toEqual({
      planName: "Claude Team (7 seats)",
      cost: "147",
      currency: "USD",
      cycle: "monthly",
      renewal: "2026-11-04",
      autoRenew: true,
      card: "Deepak SBI Elite",
      pending: "0",
      notes: "",
    });
    expect(planBody(f)).toEqual({
      planName: "Claude Team (7 seats)",
      cost: 147,
      currency: "USD",
      billingCycle: "monthly",
      renewalDate: "2026-11-04",
      autoRenew: true,
      cardName: "Deepak SBI Elite",
      pendingInvoice: 0,
      notes: null,
    });
  });

  it("blank form for a new plan; empty text becomes null", () => {
    const f = planFormFrom(null);
    expect(f.cost).toBe("0");
    expect(planBody({ ...f, planName: " Cursor Pro ", renewal: "", card: "  " })).toMatchObject({
      planName: "Cursor Pro",
      renewalDate: null,
      cardName: null,
    });
  });

  it("samePlan ignores number formatting but notices real edits", () => {
    const f = planFormFrom(sub);
    expect(samePlan(f, { ...f, cost: "147.00" })).toBe(true);
    expect(samePlan(f, { ...f, cost: "150" })).toBe(false);
    expect(samePlan(f, { ...f, currency: "INR" })).toBe(false);
    expect(samePlan(f, { ...f, renewal: "2026-12-04" })).toBe(false);
    expect(samePlan(f, { ...f, autoRenew: false })).toBe(false);
    expect(samePlan(f, { ...f, card: "Other" })).toBe(false);
  });

  it("validates the plan name and amounts", () => {
    const f = planFormFrom(sub);
    expect(planError(f)).toBeNull();
    expect(planError({ ...f, planName: "  " })).toBe("Plan name is required");
    expect(planError({ ...f, cost: "-1" })).toBe("Amounts can't be negative");
    expect(planError({ ...f, pending: "-5" })).toBe("Amounts can't be negative");
    expect(planError({ ...f, cost: "abc" })).toBe("Enter amounts as numbers");
  });
});
