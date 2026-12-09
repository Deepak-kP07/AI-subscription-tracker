"use client";

import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { HIDE_EXPIRED_AFTER_DAYS } from "@/lib/tracker/compute";
import type { AccountState, Tool } from "@/lib/tracker/types";
import { SimpleSelect } from "@/components/core/simple-select";

export interface FilterState {
  tool: Tool | "all";
  state: AccountState | "all";
  mine: boolean;
  q: string;
}

export const DEFAULT_FILTERS: FilterState = { tool: "all", state: "all", mine: false, q: "" };

export interface ExpiredToggle {
  count: number; // hidden accounts: hidden by hand, or more than HIDE_EXPIRED_AFTER_DAYS days past renewal
  inUse: number; // of those, how many someone is using
  show: boolean;
  onChange: (show: boolean) => void;
}

export function Filters({
  value,
  onChange,
  expired,
  useFirst,
}: {
  value: FilterState;
  onChange: (v: FilterState) => void;
  expired?: ExpiredToggle;
  useFirst?: { on: boolean; onChange: (on: boolean) => void };
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
      <div className="relative col-span-2 sm:w-64">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={value.q}
          onChange={(e) => onChange({ ...value, q: e.target.value })}
          placeholder="Search email…"
          className="pl-8"
          aria-label="Search by email"
        />
      </div>
      <SimpleSelect
        ariaLabel="Tool"
        className="sm:w-32"
        value={value.tool}
        onChange={(tool) => onChange({ ...value, tool })}
        options={[
          { value: "all", label: "All tools" },
          { value: "claude", label: "Claude" },
          { value: "cursor", label: "Cursor" },
        ]}
      />
      <SimpleSelect
        ariaLabel="State"
        className="sm:w-36"
        value={value.state}
        onChange={(state) => onChange({ ...value, state })}
        options={[
          { value: "all", label: "All states" },
          { value: "free", label: "Free" },
          { value: "in_use", label: "In use" },
          { value: "exhausted", label: "Exhausted" },
          { value: "not_working", label: "Not working" },
          { value: "expired", label: "Expired" },
        ]}
      />
      <Label className="col-span-2 flex items-center gap-2 text-sm font-normal sm:col-span-1">
        <Switch checked={value.mine} onCheckedChange={(mine) => onChange({ ...value, mine })} />
        Only my accounts
      </Label>
      {useFirst && (
        <Label
          className="col-span-2 flex items-center gap-2 text-sm font-normal sm:col-span-1"
          title="Plans ending soonest first, then the most limit left; exhausted, not working and expired accounts go last"
        >
          <Switch checked={useFirst.on} onCheckedChange={useFirst.onChange} />
          Sort: use first
        </Label>
      )}
      {expired && expired.count > 0 && (
        <Label className="col-span-2 flex items-center gap-2 text-sm font-normal sm:col-span-1">
          <Switch checked={expired.show} onCheckedChange={expired.onChange} />
          <span>
            Show all{" "}
            <span
              className="text-muted-foreground"
              title={`Hidden by someone, or more than ${HIDE_EXPIRED_AFTER_DAYS} days past renewal`}
            >
              ({expired.count} hidden
              {expired.inUse > 0 && `, ${expired.inUse} in use`})
            </span>
          </span>
        </Label>
      )}
    </div>
  );
}
