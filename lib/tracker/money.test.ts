import { describe, expect, it } from "vitest";
import { formatMoney, formatTotals } from "@/lib/tracker/money";

describe("money formatting", () => {
  it("dollars with cents, rupees with Indian digit grouping", () => {
    expect(formatMoney(147)).toBe("$147.00");
    expect(formatMoney(2399.5)).toBe("$2,399.50");
    expect(formatMoney(1700, "INR")).toBe("₹1,700");
    expect(formatMoney(170000, "INR")).toBe("₹1,70,000");
    expect(formatMoney(99.5, "INR")).toBe("₹99.5");
  });

  it("totals show each currency that has something to pay, never mixed into one number", () => {
    expect(formatTotals({ USD: 2386, INR: 1700 })).toBe("$2,386.00 + ₹1,700");
    expect(formatTotals({ USD: 0, INR: 1700 })).toBe("₹1,700");
    expect(formatTotals({ USD: 243, INR: 0 })).toBe("$243.00");
    expect(formatTotals({ USD: 0, INR: 0 })).toBe("$0.00");
  });
});
