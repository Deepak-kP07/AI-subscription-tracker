import { formatTotals } from "@/lib/tracker/money";
import { TOOLS, TOOL_LABEL, type Board } from "@/lib/tracker/types";
import { cn } from "@/lib/utils";

export function SummaryStrip({
  summary,
  billText,
  overdue,
  dueSoon,
  updatedText,
}: {
  summary: Board["summary"];
  billText: string | null; // next month's projected bill; billing info, so admins only
  overdue: number; // red rows: expired or past their renewal date
  dueSoon: number; // orange rows: renewing within the warning window
  updatedText: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      {TOOLS.map((t) => (
        <span key={t}>
          {TOOL_LABEL[t]}:{" "}
          <span
            className={cn(
              "font-semibold tabular-nums",
              summary.freeByTool[t] > 0 ? "text-success" : "text-danger",
            )}
          >
            {summary.freeByTool[t]} free
          </span>
        </span>
      ))}
      {overdue > 0 && (
        <span>
          <span className="font-semibold text-danger tabular-nums">{overdue}</span> overdue
        </span>
      )}
      {dueSoon > 0 && (
        <span>
          <span className="font-semibold text-warning tabular-nums">{dueSoon}</span> due soon
        </span>
      )}
      {billText !== null && (
        <span title={`Monthly average (annual ÷ 12): ${formatTotals(summary.monthlySpend)}`}>
          Bill next month: <span className="font-semibold tabular-nums">{billText}</span>
        </span>
      )}
      <span className="ml-auto text-xs text-muted-foreground" aria-live="polite">
        {updatedText}
      </span>
    </div>
  );
}
