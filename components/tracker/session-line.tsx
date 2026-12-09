import { formatInTimeZone } from "date-fns-tz";
import { TZ } from "@/lib/core/time";
import { sessionUsage } from "@/lib/tracker/compute";
import type { AccountRow } from "@/lib/tracker/types";
import { cn } from "@/lib/utils";

/** "5h session: 27% · resets 2:50 PM", or "5h session: not started". Nothing until Claude Code has reported one. */
export function SessionLine({ account, now, className }: { account: Pick<AccountRow, "session_pct" | "session_resets_at">; now: Date; className?: string }) {
  const s = sessionUsage(account, now);
  if (!s) return null;
  return (
    <div className={cn("text-xs text-muted-foreground tabular-nums", className)}>
      5h session:{" "}
      {s.active ? (
        <>
          <span className={cn("font-medium text-foreground", s.pct >= 80 && "text-danger", s.pct >= 50 && s.pct < 80 && "text-warning")}>{s.pct}%</span>
          {s.resetsAt && <> · resets {formatInTimeZone(s.resetsAt, TZ, "h:mm a")}</>}
        </>
      ) : (
        "not started"
      )}
    </div>
  );
}
