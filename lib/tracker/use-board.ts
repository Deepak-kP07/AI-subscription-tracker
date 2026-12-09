"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";
import { ApiError, api } from "@/lib/core/client";
import { useAction as useCoreAction } from "@/lib/core/use-action";
import { buildBoard, HIDE_EXPIRED_AFTER_DAYS, isAutoHidden } from "@/lib/tracker/compute";
import type { BoardResponse, DerivedAccount } from "@/lib/tracker/types";

export const BOARD_KEY = ["board"] as const;

const isAuthError = (err: unknown) => err instanceof ApiError && (err.status === 401 || err.status === 403);

export function useBoard() {
  return useQuery({
    queryKey: BOARD_KEY,
    queryFn: () => api<BoardResponse>("/api/tracker/board"),
    refetchInterval: 10_000, // keeps polling on 403, so access granted by a teammate takes effect without a reload
    refetchOnWindowFocus: true,
    retry: (count, err) => !isAuthError(err) && count < 1,
  });
}

/** Tracker write: the shared helper, plus a refresh of the board and the activity log. */
export function useAction<V>(
  fn: (vars: V) => Promise<unknown>,
  opts: { success?: string | ((vars: V) => string); invalidate?: readonly (readonly unknown[])[] } = {},
) {
  return useCoreAction(fn, { ...opts, invalidate: [BOARD_KEY, ["activity"], ...(opts.invalidate ?? [])] });
}

/** Usage update with an optimistic board recompute (PRD F3). The server stamps who did it. */
export function useSetUsage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { accountId: string; pct: number }) =>
      api(`/api/tracker/accounts/${v.accountId}/usage`, { body: { pct: v.pct } }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: BOARD_KEY });
      const prev = qc.getQueryData<BoardResponse>(BOARD_KEY);
      if (prev) {
        const now = new Date();
        const raw = {
          ...prev.raw,
          accounts: prev.raw.accounts.map((a) =>
            a.id === v.accountId
              ? { ...a, usage_pct: v.pct, usage_updated_at: now.toISOString(), usage_updated_by: prev.me.id, usage_source: "manual" as const }
              : a,
          ),
        };
        qc.setQueryData<BoardResponse>(BOARD_KEY, { ...buildBoard(raw, now), me: prev.me, requests: prev.requests, autoUsage: prev.autoUsage });
      }
      return { prev };
    },
    onSuccess: (_d, v) => toast.success(`Usage set to ${v.pct}%`),
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(BOARD_KEY, ctx.prev);
      toast.error(err instanceof Error ? err.message : "Could not save usage");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: BOARD_KEY });
      void qc.invalidateQueries({ queryKey: ["activity"] });
    },
  });
}

/** Hide / unhide an account (the ⋮ menu). Shared by everyone; "Show all" reveals hidden accounts. */
export function useSetHidden() {
  const qc = useQueryClient();
  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: BOARD_KEY });
    void qc.invalidateQueries({ queryKey: ["activity"] });
  }, [qc]);
  const mutation = useMutation({
    mutationFn: (v: { id: string; hidden: boolean }) => api(`/api/tracker/accounts/${v.id}`, { method: "PATCH", body: { hidden: v.hidden } }),
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save"),
    onSettled: refresh,
  });
  const { mutate } = mutation;

  return useCallback(
    (account: DerivedAccount, hidden: boolean) => {
      mutate(
        { id: account.id, hidden },
        {
          onSuccess: () => {
            if (hidden) {
              toast.success(`Hidden ${account.email}`, {
                description: "Switch on Show all to see hidden accounts.",
                action: {
                  label: "Undo",
                  onClick: () => {
                    void api(`/api/tracker/accounts/${account.id}`, { method: "PATCH", body: { hidden: false } })
                      .then(() => toast.success("Restored"))
                      .catch((e) => toast.error(e instanceof Error ? e.message : "Could not undo"))
                      .finally(refresh);
                  },
                },
              });
            } else {
              toast.success(`Unhidden ${account.email}`, {
                description: isAutoHidden(account)
                  ? `It is still hidden automatically: its plan is more than ${HIDE_EXPIRED_AFTER_DAYS} days past renewal. Update the renewal date to bring it back.`
                  : undefined,
              });
            }
          },
        },
      );
    },
    [mutate, refresh],
  );
}
