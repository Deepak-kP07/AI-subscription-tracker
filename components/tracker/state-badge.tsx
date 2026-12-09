import { cn } from "@/lib/utils";
import type { AccountState, RenewalStatus } from "@/lib/tracker/types";

// Same colours as the sheet: green free, blue in use, amber near limit/exhausted, red expired/not working.
export const STATE_META: Record<AccountState, { label: string; className: string }> = {
  free: {
    label: "Free",
    className: "tag-green",
  },
  in_use: { label: "In use", className: "tag-blue" },
  exhausted: {
    label: "Exhausted",
    className: "tag-amber",
  },
  not_working: { label: "Not working", className: "tag-red" },
  expired: { label: "Expired", className: "tag-red" },
};

export function StateBadge({ state, className }: { state: AccountState; className?: string }) {
  const meta = STATE_META[state];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        meta.className,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}

// Renewal status, worded like the sheet's Status column.
export const RENEWAL_META: Record<RenewalStatus, { label: string; className: string }> = {
  active: {
    label: "Active",
    className: "tag-green",
  },
  due_soon: {
    label: "Due soon",
    className: "tag-orange",
  },
  expired: { label: "Expired", className: "bg-danger text-background" },
  renewal_passed: {
    label: "Renewal passed",
    className: "bg-danger-soft text-danger ring-1 ring-danger/50",
  },
  no_date: { label: "No date", className: "bg-muted text-muted-foreground" },
  no_plan: { label: "No plan", className: "bg-muted text-muted-foreground" },
};

export function RenewalBadge({ status, className }: { status: RenewalStatus; className?: string }) {
  const meta = RENEWAL_META[status];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        meta.className,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}
