"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

/** Generic write: toast on success/error, then refresh the given queries. */
export function useAction<V>(
  fn: (vars: V) => Promise<unknown>,
  opts: { success?: string | ((vars: V) => string); invalidate?: readonly (readonly unknown[])[] } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_data, vars) => {
      const msg = typeof opts.success === "function" ? opts.success(vars) : opts.success;
      if (msg) toast.success(msg);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Something went wrong"),
    onSettled: () => {
      for (const key of opts.invalidate ?? []) void qc.invalidateQueries({ queryKey: key });
    },
  });
}
