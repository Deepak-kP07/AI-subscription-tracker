import type { ActivityEntry } from "@/lib/tracker/types";

const FIELD_LABEL: Record<string, string> = {
  tool: "tool",
  email: "email",
  subscription_id: "subscription",
  condition: "condition",
  reset_weekday: "reset day",
  reset_time: "reset time",
  notes: "notes",
  plan_name: "plan name",
  cost: "cost",
  currency: "currency",
  billing_cycle: "cycle",
  renewal_date: "renewal date",
  auto_renew: "auto-renew",
  card_name: "card",
  pending_invoice: "pending invoice",
};

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** "Deepak made Komal an admin, deactivated Komal" */
function describeMemberEdit(who: string, d: Record<string, unknown>): string {
  const after = (d.after ?? {}) as Record<string, unknown>;
  const before = (d.before ?? {}) as Record<string, unknown>;
  const name = str(d.member_name) || "a member";
  const parts: string[] = [];
  if ("is_admin" in after) parts.push(after.is_admin ? `made ${name} an admin` : `removed admin from ${name}`);
  if ("is_active" in after) parts.push(after.is_active ? `reactivated ${name}` : `deactivated ${name}`);
  if ("email" in after) parts.push(after.email ? `set ${name}'s sign-in email` : `cleared ${name}'s sign-in email`);
  for (const [key, label] of [["can_tracker", "the account tracker"]] as const) {
    if (key in after) parts.push(after[key] ? `gave ${name} access to ${label}` : `removed ${name}'s access to ${label}`);
  }
  if ("name" in after && before.name && before.name !== after.name) parts.push(`renamed ${str(before.name)} to ${str(after.name)}`);
  return parts.length ? `${who} ${parts.join(", ")}` : `${who} updated ${name}`;
}

/** Filters for the admin panel's activity tab. An empty list of actions means "everything". */
export const ACTIVITY_GROUPS: { value: string; label: string; actions: string[] }[] = [
  { value: "all", label: "Everything", actions: [] },
  { value: "usage", label: "Usage updates", actions: ["usage_update", "usage_auto"] },
  { value: "assign", label: "Assign / unassign", actions: ["assign", "unassign"] },
  { value: "requests", label: "Account requests", actions: ["request", "request_approve", "request_reject", "request_cancel"] },
  { value: "accounts", label: "Account changes", actions: ["create", "edit", "condition", "archive", "unarchive", "hide", "unhide", "delete"] },
  {
    value: "plans",
    label: "Plans & billing",
    actions: ["subscription_create", "subscription_edit", "subscription_archive", "subscription_unarchive", "subscription_delete"],
  },
  { value: "access", label: "People & access", actions: ["member_create", "member_edit"] },
  { value: "settings", label: "Settings", actions: ["settings"] },
];

/**
 * Sign-in emails are only for admins. Activity entries about people can carry them in their details,
 * so strip those before showing the log to anyone else.
 */
export function redactActivityDetails<T extends { action: string; details: Record<string, unknown> }>(entry: T): T {
  if (!entry.action.startsWith("member_")) return entry;
  const strip = (v: unknown) => {
    if (!v || typeof v !== "object") return v;
    const { email: _email, ...rest } = v as Record<string, unknown>;
    void _email;
    return rest;
  };
  const { email: _email, ...details } = entry.details;
  void _email;
  return { ...entry, details: { ...details, before: strip(details.before), after: strip(details.after) } };
}

/** "Alex set usage 40% → 70% on claude3@example.com". */
export function describeActivity(e: ActivityEntry): string {
  const who = e.member_name ?? "Someone";
  const on = e.account_email ?? "a deleted account";
  const d = e.details ?? {};
  const via = d.via === "reassign" ? " (reassign)" : "";
  const changes = (d.changes ?? {}) as Record<string, { from: unknown; to: unknown }>;
  const changed = Object.keys(changes)
    .map((k) => FIELD_LABEL[k] ?? k)
    .join(", ");

  switch (e.action) {
    case "usage_update":
      return `${who} set usage ${str(d.old)}% → ${str(d.new)}% on ${on}${via}`;
    case "usage_auto":
      return `${e.member_name ? `${e.member_name}'s ` : ""}Claude Code reported ${str(d.old)}% → ${str(d.new)}% on ${on}`;
    case "assign":
      if (d.auto) return `${str(d.member_name) || who} put on ${on}: their Claude Code is using it`;
      return `${who} assigned ${str(d.member_name) || "a member"} to ${on}${via}`;
    case "unassign":
      if (d.auto)
        return `${str(d.member_name) || who} taken off ${on}: ${d.reason === "moved" ? "their Claude Code is using another account" : `no Claude Code report on it for ${str(d.hours)} h`}`;
      return `${who} removed ${str(d.member_name) || "a member"} from ${on}${via}`;
    case "condition":
      return `${who} marked ${on} as ${changes.condition?.to === "not_working" ? "Not working" : "Working"}`;
    case "create":
      return d.source === "sheet import" ? `${on} imported from the sheet` : `${who} added ${on}`;
    case "archive":
      return `${who} archived ${on}`;
    case "unarchive":
      return `${who} restored ${on}`;
    case "hide":
      return `${who} hid ${on}`;
    case "unhide":
      return `${who} unhid ${on}`;
    case "edit":
      return `${who} edited ${on}${changed ? ` (${changed})` : ""}`;
    case "subscription_create":
      return `${who} added subscription ${str(d.plan_name)}`;
    case "subscription_edit":
      return `${who} edited subscription ${str(d.plan_name)}${changed ? ` (${changed})` : ""}`;
    case "subscription_archive":
      return `${who} archived subscription ${str(d.plan_name)}`;
    case "subscription_unarchive":
      return `${who} restored subscription ${str(d.plan_name)}`;
    case "delete":
      return `${who} deleted ${str(d.email) || "an account"}`;
    case "subscription_delete":
      return `${who} deleted subscription ${str(d.plan_name)}`;
    case "request":
      return `${who} asked for ${on}`;
    case "request_approve":
      return `${who} approved ${str(d.member_name) || "a member"}'s request for ${on}`;
    case "request_reject":
      return `${who} rejected ${str(d.member_name) || "a member"}'s request for ${on}`;
    case "request_cancel":
      return `${who} cancelled ${str(d.member_name) || "a member"}'s request for ${on}`;
    case "settings":
      return `${who} changed alert settings`;
    case "member_create":
      return `${who} added ${str(d.member_name)}${d.is_admin ? " as an admin" : ""}`;
    case "member_edit":
      return describeMemberEdit(who, d);
    default:
      return `${who} · ${e.action}${e.account_email ? ` on ${on}` : ""}`;
  }
}
