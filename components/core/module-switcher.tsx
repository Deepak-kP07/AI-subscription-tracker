"use client";

import Link from "next/link";
import { MODULES, type ModuleAccess, type ModuleId } from "@/lib/core/modules";
import { cn } from "@/lib/utils";

/** The brand mark, top-left on every screen. Goes to the home page. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <Link href="/" aria-label="AI Account Tracker home" className={cn("flex shrink-0 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/60", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
      <img src="/brand/logo-256.png" alt="" width={28} height={28} className="size-7" />
    </Link>
  );
}

/** The module title, top-left. */
export function ModuleSwitcher({ current, className }: { current: ModuleId; me?: ModuleAccess; className?: string }) {
  const label = MODULES.find((m) => m.id === current)?.label ?? "AI Account Tracker";
  return <h1 className={cn("truncate text-base font-semibold tracking-tight sm:text-lg", className)}>{label}</h1>;
}
