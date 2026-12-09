import { cn } from "@/lib/utils";

/** Green < 50, amber 50–79, red ≥ 80; striped grey when auto-zeroed after a reset (PRD F2). */
export function usageColor(pct: number): string {
  if (pct >= 80) return "bg-danger";
  if (pct >= 50) return "bg-warning";
  return "bg-success";
}

export function UsageBar({
  pct,
  autoZeroed,
  className,
  compact,
}: {
  pct: number;
  autoZeroed: boolean;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn("w-full", className)}>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium tabular-nums">{pct}% used</span>
        {autoZeroed && <span className="text-muted-foreground">reset — not updated yet</span>}
      </div>
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-full bg-muted",
          compact ? "h-2" : "h-3",
          autoZeroed && "bar-striped",
        )}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={`${pct}% of weekly limit used`}
      >
        {!autoZeroed && (
          <div
            className={cn("h-full rounded-full transition-[width] duration-300", usageColor(pct))}
            style={{ width: `${pct}%` }}
          />
        )}
      </div>
    </div>
  );
}
