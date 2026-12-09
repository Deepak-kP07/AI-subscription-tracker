import { CURRENCIES, type Currency } from "@/lib/tracker/types";

const MONEY_FORMAT: Record<Currency, Intl.NumberFormat> = {
  USD: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }),
  INR: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 }),
};

/** 147 -> "$147.00", 1700 (INR) -> "₹1,700" */
export function formatMoney(n: number, currency: Currency = "USD"): string {
  return MONEY_FORMAT[currency].format(n);
}

/** { USD: 2386, INR: 1700 } -> "$2,386.00 + ₹1,700"; currencies with nothing to pay are left out. */
export function formatTotals(totals: Record<Currency, number>): string {
  const parts = CURRENCIES.filter((c) => totals[c] > 0).map((c) => formatMoney(totals[c], c));
  return parts.length ? parts.join(" + ") : formatMoney(0, "USD");
}
