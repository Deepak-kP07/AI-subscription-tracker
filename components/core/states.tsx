import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Loading, empty and error states shared by every module, so they look and read the same.

/** Rows of placeholder lines while a list loads. */
export function ListSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={cn("grid gap-2", className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-xl border bg-card p-3">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="grid flex-1 gap-1.5">
            <Skeleton className="h-3.5" style={{ width: `${55 + ((i * 17) % 35)}%` }} />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Placeholder tiles while a dashboard loads. */
export function TilesSkeleton({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={cn("grid grid-cols-2 gap-3 lg:grid-cols-4", className)}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="grid gap-3 rounded-xl border bg-card p-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-6 w-28" />
        </div>
      ))}
    </div>
  );
}

/** A centred page-level loading state for a whole screen. */
export function PageSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-6">
      <TilesSkeleton />
      <ListSkeleton rows={6} />
    </div>
  );
}

/** Nothing to show yet: say why and offer the one useful next step. */
export function EmptyState({ icon: Icon, title, children, action, className }: { icon?: LucideIcon; title: string; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid justify-items-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center", className)}>
      {Icon && (
        <span className="grid size-11 place-items-center rounded-full bg-accent text-accent-foreground">
          <Icon className="size-5" />
        </span>
      )}
      <div className="grid max-w-sm gap-1">
        <p className="font-medium">{title}</p>
        {children && <p className="text-sm text-balance text-muted-foreground">{children}</p>}
      </div>
      {action}
    </div>
  );
}

/** Something failed: name the problem and how to recover. */
export function ErrorState({ title, message, action, className }: { title: string; message?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div role="alert" className={cn("grid gap-2 rounded-xl border border-danger/25 bg-danger-soft p-4 text-sm", className)}>
      <p className="font-medium text-danger">{title}</p>
      {message && <p className="text-foreground/80">{message}</p>}
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
