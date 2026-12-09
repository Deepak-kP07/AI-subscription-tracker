"use client";

import { GaugeIcon, HistoryIcon, ZapIcon } from "lucide-react";
import { AppHeader } from "@/components/core/app-header";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { MemberRow } from "@/lib/tracker/types";
import { useBoardUI } from "@/components/tracker/board-ui";

/** Opens the list of accounts with the most room left and the soonest reset. */
const LABEL = "Need more usage?";

/** `showAutoUsage`: on a Claude account and not connected yet. Once connected, the status lives on the profile. */
export function Header({ me, showAutoUsage }: { me: MemberRow; showAutoUsage: boolean }) {
  const ui = useBoardUI();
  const findFree = () => ui.open({ kind: "findFree", tool: null });

  return (
    <AppHeader
      current="tracker"
      me={me}
      actions={
        <>
          <Button onClick={findFree} className="hidden sm:inline-flex">
            <ZapIcon /> {LABEL}
          </Button>
          <Tooltip>
            <TooltipTrigger render={<Button onClick={findFree} size="icon" className="sm:hidden" aria-label={LABEL} />}>
              <ZapIcon />
            </TooltipTrigger>
            <TooltipContent side="bottom">{LABEL}</TooltipContent>
          </Tooltip>
        </>
      }
      menuItems={
        <>
          <DropdownMenuItem onClick={() => ui.open({ kind: "activity", accountId: null })}>
            <HistoryIcon /> Recent activity
          </DropdownMenuItem>
          {showAutoUsage && (
            <DropdownMenuItem onClick={() => ui.open({ kind: "autoUsage", memberId: me.id })}>
              <GaugeIcon /> Set up auto usage
            </DropdownMenuItem>
          )}
        </>
      }
    />
  );
}
