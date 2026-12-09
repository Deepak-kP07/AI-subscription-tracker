"use client";

import { RotateCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RetryButton() {
  return (
    <Button onClick={() => window.location.reload()} className="gap-2">
      <RotateCwIcon /> Try again
    </Button>
  );
}
