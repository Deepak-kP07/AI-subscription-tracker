"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface Option<T extends string> {
  value: T;
  label: string;
}

/** Thin wrapper over the Base UI select for plain string options. */
export function SimpleSelect<T extends string>({
  value,
  onChange,
  options,
  placeholder,
  className,
  id,
  ariaLabel,
  disabled,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Option<T>[];
  placeholder?: string;
  className?: string;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <Select
      items={options}
      // Not modal: a filter must never lock the page's scrolling or cover it while it closes.
      modal={false}
      value={value}
      disabled={disabled}
      onValueChange={(v) => {
        if (v !== null) onChange(v as T);
      }}
    >
      <SelectTrigger id={id} aria-label={ariaLabel} className={cn("w-full", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
