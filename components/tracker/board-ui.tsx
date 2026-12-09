"use client";

import { createContext, useContext } from "react";
import type { Tool, DerivedAccount } from "@/lib/tracker/types";

// Which dialog/drawer is open. One at a time keeps state simple.
export type Modal =
  | { kind: "account"; accountId: string | null; tool?: Tool }
  | { kind: "subscription"; subscriptionId: string | null }
  | { kind: "findFree"; tool: Tool | null; targetId?: string }
  | { kind: "usage"; accountId: string }
  | { kind: "activity"; accountId: string | null }
  | { kind: "autoUsage"; memberId: string };

export const BoardUIContext = createContext<{
  open: (m: Modal) => void;
  close: () => void;
  meId: string;
  isAdmin: boolean;
  setHidden: (account: DerivedAccount, hidden: boolean) => void;
  /** Admins can change any account; everyone else only the accounts they are assigned to. */
  canEdit: (account: DerivedAccount) => boolean;
} | null>(null);

export function useBoardUI() {
  const ctx = useContext(BoardUIContext);
  if (!ctx) throw new Error("useBoardUI must be used inside the board");
  return ctx;
}
