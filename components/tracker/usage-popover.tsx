"use client";

import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useBoardUI } from "@/components/tracker/board-ui";
import type { DerivedAccount } from "@/lib/tracker/types";
import { cn } from "@/lib/utils";
import { UsageEditor } from "@/components/tracker/usage-editor";

/** Tap the usage bar → popover with quick buttons and a slider (PRD F3). Shared by the cards and the table. */
export function UsagePopover({
  account,
  className,
  children,
}: {
  account: DerivedAccount;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ui = useBoardUI();
  if (!ui.canEdit(account)) {
    // Not on this account: the bar is shown, but it is not a button.
    return (
      <div className={cn(className, "cursor-default hover:bg-transparent")} title="Only the people on this account (and admins) can update its usage">
        {children}
      </div>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={className} aria-label={`Update usage for ${account.email}`}>
        {children}
      </PopoverTrigger>
      <PopoverContent className="w-80" align="start">
        {open && <UsageEditor account={account} onDone={() => setOpen(false)} />}
      </PopoverContent>
    </Popover>
  );
}
