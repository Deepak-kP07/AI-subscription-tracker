// Pure parsing + clean-up for importing the old Google Sheet (PRD section 8).
// Kept free of I/O so it can be unit-tested; scripts/seed.ts does the writes.

import type { Condition, Tool } from "@/lib/tracker/types";

export type SheetRow = Record<string, string>;

/** Normalised header key → candidate spellings (after lowercasing and stripping non-alphanumerics). */
const COLUMNS = {
  tool: ["toolname", "tool"],
  email: ["accountemail", "email", "account"],
  usedBy: ["usedbynames", "usedby", "users", "user"],
  cost: ["cost", "costusd", "price"],
  renewal: ["renewaldate", "renewal", "renewson"],
  autoRenew: ["autorenew", "autorenewal"],
  card: ["cardname", "card"],
  pending: ["pendinginvoice", "pendinginvoiceusd", "pending"],
  notes: ["notes", "note", "remarks"],
  condition: ["condition"],
  reset: ["limitresetson", "limitresetsons", "limitreseton", "limitresets", "resetson", "reset", "weeklyreset"],
} as const;

export type ColumnKey = keyof typeof COLUMNS;

const normKey = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Map our column keys to the actual header names in the CSV. */
export function resolveColumns(headers: string[]): { map: Partial<Record<ColumnKey, string>>; missing: ColumnKey[] } {
  const byNorm = new Map(headers.map((h) => [normKey(h), h]));
  const map: Partial<Record<ColumnKey, string>> = {};
  for (const [key, candidates] of Object.entries(COLUMNS) as [ColumnKey, readonly string[]][]) {
    const hit = candidates.find((c) => byNorm.has(c));
    if (hit) map[key] = byNorm.get(hit);
  }
  const missing = (["tool", "email"] as ColumnKey[]).filter((k) => !map[k]);
  return { map, missing };
}

export function parseTool(v: string): Tool | null {
  const s = v.trim().toLowerCase();
  if (s.includes("claude")) return "claude";
  if (s.includes("cursor")) return "cursor";
  return null;
}

/** Lowercase, trim and fix the known "gmial.com" typo. Domain-less values are returned as-is (no "@"). */
export function cleanEmail(v: string): string {
  return v
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/@gmial\.com$/, "@gmail.com")
    .replace(/@gmail\.con$/, "@gmail.com");
}

export function parseMoney(v: string | undefined): number {
  if (!v) return 0;
  const n = Number(v.replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

export function parseBool(v: string | undefined): boolean {
  return /^(y|yes|true|on|1|auto|enabled?)$/i.test((v ?? "").trim());
}

export function parseCondition(v: string | undefined): Condition {
  return /not\s*-?\s*working|broken|blocked|banned|dead|disabled/i.test(v ?? "") ? "not_working" : "working";
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function isoDate(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** DD/MM/YYYY (team format), DD-MM-YYYY, YYYY-MM-DD, "4 Nov 2026", "Nov 4, 2026" → YYYY-MM-DD. */
export function parseDate(v: string | undefined): string | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return isoDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/.exec(s);
  if (m) return isoDate(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?,?\s+(\d{2,4})$/i.exec(s);
  if (m && MONTHS[m[2].toLowerCase()]) return isoDate(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2,4})$/i.exec(s);
  if (m && MONTHS[m[1].toLowerCase()]) return isoDate(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  return null;
}

const WEEKDAY_PREFIX = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/**
 * "Wed 11:30 AM" / "monday 00:30" / "Mon 12.30am" → { weekday, time }.
 * Anything else that is non-empty (e.g. "25 apri", a monthly date) → { note }.
 */
export function parseReset(v: string | undefined): { weekday: number; time: string } | { note: string } | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  const m = /^([a-z]{3})[a-z]*\.?,?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/i.exec(s);
  if (m) {
    const weekday = WEEKDAY_PREFIX.indexOf(m[1].toLowerCase());
    let h = Number(m[2]);
    const min = Number(m[3] ?? 0);
    const ampm = m[4]?.toLowerCase();
    if (weekday >= 0 && min < 60 && ((ampm && h >= 1 && h <= 12) || (!ampm && h <= 23))) {
      if (ampm === "am" && h === 12) h = 0;
      if (ampm === "pm" && h !== 12) h += 12;
      return { weekday, time: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` };
    }
  }
  return { note: `Reset (from sheet): ${s}` };
}

/** "Komal, Anusha & Mohan" → ["Komal", "Anusha", "Mohan"] */
export function splitNames(v: string | undefined): string[] {
  return (v ?? "")
    .split(/,|\/|&|;|\band\b|\n/i)
    .map((n) => n.trim().replace(/\s+/g, " "))
    .filter((n) => n && !/^(-|none|na|n\/a|nil)$/i.test(n))
    .map((n) => n.charAt(0).toUpperCase() + n.slice(1));
}

// Example shared plan grouping for multi-seat Team subscriptions.
export const TEAM_GROUPS: { tool: Tool; planName: string; match: RegExp }[] = [
  { tool: "claude", planName: "Claude Team (7 seats)", match: /^(sales|claude\d*)@example\.com$/ },
];

export interface PlannedSubscription {
  key: string;
  tool: Tool;
  planName: string;
  costUsd: number;
  renewalDate: string | null;
  autoRenew: boolean;
  cardName: string | null;
  pendingInvoiceUsd: number;
  notes: string | null;
}

export interface PlannedAccount {
  tool: Tool;
  email: string;
  subscriptionKey: string;
  condition: Condition;
  resetWeekday: number | null;
  resetTime: string | null;
  notes: string | null;
  members: string[];
  sourceRows: number[]; // 1-based sheet rows (header = row 1)
}

export interface SeedPlan {
  subscriptions: PlannedSubscription[];
  accounts: PlannedAccount[];
  memberNames: string[];
  warnings: string[];
}

const joinNotes = (...parts: (string | null | undefined)[]) => {
  const uniq = [...new Set(parts.map((p) => p?.trim()).filter((p): p is string => !!p))];
  return uniq.length ? uniq.join(" · ") : null;
};

export function buildSeedPlan(rows: SheetRow[], headers: string[]): SeedPlan {
  const { map, missing } = resolveColumns(headers);
  if (missing.length) {
    throw new Error(`CSV is missing required column(s): ${missing.join(", ")}. Found headers: ${headers.join(" | ")}`);
  }
  const get = (row: SheetRow, k: ColumnKey) => (map[k] ? (row[map[k]!] ?? "").trim() : "");
  const warnings: string[] = [];

  // Pass 1: clean each row.
  type Clean = {
    row: number;
    tool: Tool;
    email: string;
    cost: number;
    renewal: string | null;
    autoRenew: boolean;
    card: string | null;
    pending: number;
    notes: string | null;
    condition: Condition;
    reset: ReturnType<typeof parseReset>;
    members: string[];
  };
  const cleaned: Clean[] = [];
  rows.forEach((r, i) => {
    const rowNo = i + 2;
    const rawEmail = get(r, "email");
    const rawTool = get(r, "tool");
    if (!rawEmail && !rawTool) return; // blank line
    const tool = parseTool(rawTool);
    if (!tool) {
      warnings.push(`Row ${rowNo}: unknown tool "${rawTool}" — skipped (${rawEmail})`);
      return;
    }
    const email = cleanEmail(rawEmail);
    if (!email) {
      warnings.push(`Row ${rowNo}: no email — skipped`);
      return;
    }
    if (email !== rawEmail.trim().toLowerCase()) warnings.push(`Row ${rowNo}: email "${rawEmail}" cleaned to "${email}"`);
    const rawRenewal = get(r, "renewal");
    const renewal = parseDate(rawRenewal);
    if (rawRenewal && !renewal) warnings.push(`Row ${rowNo}: could not read renewal date "${rawRenewal}" — left empty`);
    if (!rawRenewal) warnings.push(`Row ${rowNo}: ${email} has no renewal date`);
    const reset = parseReset(get(r, "reset"));
    if (reset && "note" in reset) warnings.push(`Row ${rowNo}: reset "${get(r, "reset")}" is not a weekly reset — moved to notes`);
    cleaned.push({
      row: rowNo,
      tool,
      email,
      cost: parseMoney(get(r, "cost")),
      renewal,
      autoRenew: parseBool(get(r, "autoRenew")),
      card: get(r, "card") || null,
      pending: parseMoney(get(r, "pending")),
      notes: get(r, "notes") || null,
      condition: parseCondition(get(r, "condition")),
      reset,
      members: splitNames(get(r, "usedBy")),
    });
  });

  // Pass 2: domain-less emails ("devteam6") merge into "<local>@…" when exactly one such row exists.
  const withDomain = cleaned.filter((c) => c.email.includes("@"));
  for (const c of cleaned) {
    if (c.email.includes("@")) continue;
    const matches = [...new Set(withDomain.filter((w) => w.tool === c.tool && w.email.split("@")[0] === c.email).map((w) => w.email))];
    if (matches.length === 1) {
      warnings.push(`Row ${c.row}: "${c.email}" has no domain — merged into ${matches[0]}`);
      c.email = matches[0];
    } else {
      warnings.push(`Row ${c.row}: "${c.email}" has no domain — imported as "${c.email}@gmail.com", please check`);
      c.email = `${c.email}@gmail.com`;
    }
  }

  // Pass 3: dedupe on (tool, email); build subscriptions.
  const subs = new Map<string, PlannedSubscription>();
  const accounts = new Map<string, PlannedAccount>();
  for (const c of cleaned) {
    const group = TEAM_GROUPS.find((g) => g.tool === c.tool && g.match.test(c.email));
    const subKey = group ? `group:${group.planName}` : `acct:${c.tool}:${c.email}`;
    const prevSub = subs.get(subKey);
    subs.set(subKey, {
      key: subKey,
      tool: c.tool,
      planName: group ? group.planName : `${c.tool === "claude" ? "Claude" : "Cursor"} — ${c.email}`,
      // Shared plans list the same cost on every row; take it once, not per row.
      costUsd: Math.max(prevSub?.costUsd ?? 0, c.cost),
      renewalDate: prevSub?.renewalDate ?? c.renewal,
      autoRenew: (prevSub?.autoRenew ?? false) || c.autoRenew,
      cardName: prevSub?.cardName ?? c.card,
      pendingInvoiceUsd: Math.max(prevSub?.pendingInvoiceUsd ?? 0, c.pending),
      notes: group ? prevSub?.notes ?? null : joinNotes(prevSub?.notes, c.notes),
    });

    const accKey = `${c.tool}:${c.email}`;
    const prev = accounts.get(accKey);
    if (prev) warnings.push(`Row ${c.row}: duplicate of row ${prev.sourceRows[0]} (${c.email}) — merged`);
    const weekly = c.reset && "weekday" in c.reset ? c.reset : null;
    const resetNote = c.reset && "note" in c.reset ? c.reset.note : null;
    accounts.set(accKey, {
      tool: c.tool,
      email: c.email,
      subscriptionKey: subKey,
      condition: prev?.condition === "not_working" ? "not_working" : c.condition,
      resetWeekday: prev?.resetWeekday ?? weekly?.weekday ?? null,
      resetTime: prev?.resetTime ?? weekly?.time ?? null,
      notes: joinNotes(prev?.notes, group ? c.notes : null, resetNote),
      members: [...new Set([...(prev?.members ?? []), ...c.members])],
      sourceRows: [...(prev?.sourceRows ?? []), c.row],
    });
  }

  // Drop subscriptions left without accounts (all their rows merged elsewhere).
  const usedKeys = new Set([...accounts.values()].map((a) => a.subscriptionKey));
  const memberNames = [...new Set([...accounts.values()].flatMap((a) => a.members))].sort();
  return {
    subscriptions: [...subs.values()].filter((s) => usedKeys.has(s.key)),
    accounts: [...accounts.values()],
    memberNames,
    warnings,
  };
}
