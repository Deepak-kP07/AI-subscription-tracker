"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { PlanForm } from "@/lib/tracker/plan-form";
import { CURRENCIES, CURRENCY_LABEL } from "@/lib/tracker/types";
import { DatePicker } from "@/components/core/date-picker";
import { SimpleSelect } from "@/components/core/simple-select";

const SYMBOL = { USD: "$", INR: "₹" } as const;

/**
 * The plan (subscription) fields: name, cost + currency, billing cycle, renewal date, auto-renew,
 * pending invoice, card, notes. One plan = one billing, however many accounts are on it.
 */
export function PlanFields({
  value,
  onChange,
  idPrefix,
}: {
  value: PlanForm;
  onChange: (next: PlanForm) => void;
  idPrefix: string;
}) {
  const set = <K extends keyof PlanForm>(key: K, v: PlanForm[K]) => onChange({ ...value, [key]: v });
  const id = (name: string) => `${idPrefix}-${name}`;
  const symbol = SYMBOL[value.currency];
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2 grid gap-1.5">
        <Label htmlFor={id("name")}>Plan name</Label>
        <Input
          id={id("name")}
          value={value.planName}
          onChange={(e) => set("planName", e.target.value)}
          placeholder="Claude Team (7 seats)"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={id("cost")}>Cost ({symbol})</Label>
        <Input
          id={id("cost")}
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          value={value.cost}
          onChange={(e) => set("cost", e.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={id("currency")}>Currency</Label>
        <SimpleSelect
          id={id("currency")}
          value={value.currency}
          onChange={(c) => set("currency", c)}
          options={CURRENCIES.map((c) => ({ value: c, label: CURRENCY_LABEL[c] }))}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={id("cycle")}>Billing cycle</Label>
        <SimpleSelect
          id={id("cycle")}
          value={value.cycle}
          onChange={(c) => set("cycle", c)}
          options={[
            { value: "monthly", label: "Monthly" },
            { value: "annual", label: "Annual" },
          ]}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={id("renewal")}>Renewal date</Label>
        <DatePicker id={id("renewal")} value={value.renewal} onChange={(v) => set("renewal", v)} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={id("auto")}>Auto-renew</Label>
        <Label htmlFor={id("auto")} className="flex h-8 items-center gap-2 font-normal">
          <Switch id={id("auto")} checked={value.autoRenew} onCheckedChange={(on) => set("autoRenew", on)} />
          {value.autoRenew ? "On" : "Off"}
        </Label>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={id("pending")}>Pending invoice ({symbol})</Label>
        <Input
          id={id("pending")}
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          value={value.pending}
          onChange={(e) => set("pending", e.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={id("card")}>Card</Label>
        <Input
          id={id("card")}
          value={value.card}
          onChange={(e) => set("card", e.target.value)}
          placeholder="Deepak SBI Elite"
        />
      </div>
      <div className="col-span-2 grid gap-1.5">
        <Label htmlFor={id("notes")}>Notes</Label>
        <Textarea id={id("notes")} rows={2} value={value.notes} onChange={(e) => set("notes", e.target.value)} />
      </div>
    </div>
  );
}
