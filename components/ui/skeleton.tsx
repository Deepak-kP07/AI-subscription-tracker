import { cn } from "@/lib/utils";

/** A grey placeholder shaped like the content that is loading. Pulses unless motion is reduced. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="skeleton" aria-hidden className={cn("rounded-md bg-muted motion-safe:animate-pulse", className)} {...props} />;
}

export { Skeleton };
