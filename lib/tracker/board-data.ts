import "server-only";
import { buildBoard } from "@/lib/tracker/compute";
import { db } from "@/lib/core/supabase";
import type {
  AccountMemberRow,
  AccountRow,
  Board,
  MemberRow,
  RawData,
  SettingsRow,
  SubscriptionRow,
} from "@/lib/tracker/types";

export class DbFailure extends Error {
  constructor(
    public context: string,
    public dbErr: { code?: string; message: string },
  ) {
    super(`${context}: ${dbErr.message}`);
  }
}

export async function loadRaw(): Promise<RawData> {
  const sb = db();
  const [settings, members, subscriptions, accounts, assignments] = await Promise.all([
    sb.from("settings").select("*").eq("id", 1).single(),
    sb.from("members").select("*").order("name"),
    sb.from("subscriptions").select("*").eq("archived", false),
    sb.from("accounts").select("*").eq("archived", false),
    sb.from("account_members").select("*"),
  ]);
  for (const [name, r] of Object.entries({ settings, members, subscriptions, accounts, assignments })) {
    if (r.error) throw new DbFailure(`load ${name}`, r.error);
  }

  const accountRows = (accounts.data ?? []) as AccountRow[];
  const accountIds = new Set(accountRows.map((a) => a.id));
  return {
    settings: settings.data as SettingsRow,
    members: (members.data ?? []) as MemberRow[],
    // numeric columns can arrive as strings depending on PostgREST settings. Before migration 0004 the
    // columns were cost_usd / pending_invoice_usd and every plan was in dollars, so read those too.
    subscriptions: (
      (subscriptions.data ?? []) as (SubscriptionRow & { cost_usd?: number; pending_invoice_usd?: number })[]
    ).map(({ cost_usd, pending_invoice_usd, ...s }) => ({
      ...s,
      cost: Number(s.cost ?? cost_usd ?? 0),
      pending_invoice: Number(s.pending_invoice ?? pending_invoice_usd ?? 0),
      currency: s.currency ?? "USD",
    })),
    // `hidden` does not exist until migration 0006 has been run: treat a missing value as not hidden
    accounts: accountRows.map((a) => ({ ...a, hidden: Boolean(a.hidden) })),
    assignments: ((assignments.data ?? []) as AccountMemberRow[]).filter((a) => accountIds.has(a.account_id)),
  };
}

export async function loadBoard(): Promise<Board> {
  return buildBoard(await loadRaw(), new Date());
}
