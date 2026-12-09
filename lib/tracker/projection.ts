// Projected bill: what has to be paid in each calendar month. Pure, so it can be tested.
//
// The rule, per month:
//   every monthly plan's cost  +  every annual plan whose renewal date falls in that month.
// Only active plans count. A plan is left out when:
//   - no account uses it,
//   - it has lapsed: its renewal date has passed and auto-renew is off
//     (auto-renew on = "this plan keeps renewing", so it stays in the bill every month),
//   - it is an annual plan with no renewal date (there is no way to know its month).
import { CURRENCIES, type Currency, type SubscriptionRow } from "@/lib/tracker/types";

export interface BillItem {
  subscriptionId: string;
  planName: string;
  date: string | null; // YYYY-MM-DD the charge is expected; null = monthly plan with no renewal date
  amount: number;
  currency: Currency;
  cycle: SubscriptionRow["billing_cycle"];
}

export interface BillMonth {
  key: string; // YYYY-MM
  items: BillItem[];
  totals: Record<Currency, number>;
}

export interface BillProjection {
  months: BillMonth[]; // months[0] = this month, months[1] = next month, …
  pending: Record<Currency, number>; // invoices already raised, still unpaid
  skipped: { noDate: number; expired: number; unused: number }; // plans left out, so the number is never silently short
}

type PlanForBill = Pick<
  SubscriptionRow,
  "id" | "plan_name" | "cost" | "currency" | "billing_cycle" | "renewal_date" | "auto_renew" | "pending_invoice" | "archived"
> & { accountIds?: string[] }; // the accounts on the plan, when known

const zero = (): Record<Currency, number> => ({ USD: 0, INR: 0 });
const round2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-11" + 2 -> "2027-01" */
function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

/** The billing day inside a month, clamped to the month's length (31st -> 28 Feb). */
function dayIn(key: string, day: number): string {
  const [y, m] = key.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${key}-${pad(Math.min(day, last))}`;
}

/** Is this plan being paid for? Not archived, at least one account on it, and not lapsed. */
export function isActivePlan(p: PlanForBill, today: string): boolean {
  if (p.archived) return false;
  if (p.accountIds && p.accountIds.length === 0) return false;
  return !(p.renewal_date && p.renewal_date < today && !p.auto_renew);
}

/** Per-month cost of the active plans (annual ÷ 12), per currency. */
export function activeMonthlyTotals(plans: (PlanForBill & { monthlyCost: number })[], today: string): Record<Currency, number> {
  const totals = zero();
  for (const p of plans) if (isActivePlan(p, today)) totals[p.currency] += p.monthlyCost;
  for (const c of CURRENCIES) totals[c] = round2(totals[c]);
  return totals;
}

/** `today` is the IST date (YYYY-MM-DD). Covers this month and `monthsAhead` more. */
export function projectBills(plans: PlanForBill[], today: string, monthsAhead = 5): BillProjection {
  const thisMonth = today.slice(0, 7);
  const months: BillMonth[] = [];
  for (let i = 0; i <= monthsAhead; i++) months.push({ key: addMonths(thisMonth, i), items: [], totals: zero() });
  const pending = zero();
  const skipped = { noDate: 0, expired: 0, unused: 0 };

  for (const p of plans) {
    if (p.archived) continue;
    pending[p.currency] += Number(p.pending_invoice) || 0;
    const cost = Number(p.cost) || 0;
    const renewal = p.renewal_date;

    // Not in use: no account is on this plan, so it is not something being paid for.
    if (p.accountIds && p.accountIds.length === 0) {
      skipped.unused++;
      continue;
    }
    // Lapsed: the date has passed and it does not renew by itself, so nothing more will be charged.
    if (renewal && renewal < today && !p.auto_renew) {
      skipped.expired++;
      continue;
    }
    if (p.billing_cycle === "annual" && !renewal) {
      skipped.noDate++;
      continue;
    }

    const day = renewal ? Number(renewal.slice(8, 10)) : null;
    for (const month of months) {
      let due: boolean;
      if (p.billing_cycle === "monthly") {
        // Charged every month, starting from the month of its renewal date.
        due = !renewal || renewal.slice(0, 7) <= month.key;
      } else {
        // Charged once a year, in the month of its renewal date (this year's or a later year's).
        due = renewal!.slice(5, 7) === month.key.slice(5, 7) && renewal!.slice(0, 7) <= month.key;
      }
      if (!due) continue;
      month.items.push({
        subscriptionId: p.id,
        planName: p.plan_name,
        date: day === null ? null : dayIn(month.key, day),
        amount: cost,
        currency: p.currency,
        cycle: p.billing_cycle,
      });
      month.totals[p.currency] += cost;
    }
  }

  for (const m of months) {
    m.items.sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.planName.localeCompare(b.planName));
    for (const c of CURRENCIES) m.totals[c] = round2(m.totals[c]);
  }
  for (const c of CURRENCIES) pending[c] = round2(pending[c]);
  return { months, pending, skipped };
}
