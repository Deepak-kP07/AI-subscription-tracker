"use client";

import { useState } from "react";
import { avatarHue, initials } from "@/lib/core/avatar";
import { cn } from "@/lib/utils";

/**
 * A person's picture: the one they uploaded, else their Google picture, else their initials on a
 * coloured circle. `version` changes when the picture changes, so the browser fetches the new one.
 */
export function Avatar({
  memberId,
  name,
  version,
  size = 40,
  className,
}: {
  memberId: string;
  name: string;
  version?: string | null;
  size?: number;
  className?: string;
}) {
  const src = `/api/members/${memberId}/avatar${version ? `?v=${encodeURIComponent(version)}` : ""}`;
  // Remember which picture failed, so a new version is tried again.
  const [failed, setFailed] = useState<string | null>(null);
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) };
  if (failed === src || version === null) {
    return (
      <span
        aria-hidden
        className={cn("inline-grid shrink-0 place-items-center rounded-full font-semibold text-white select-none", className)}
        style={{ ...style, backgroundColor: `hsl(${avatarHue(name)} 55% 42%)` }}
      >
        {initials(name)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a tiny picture served by our own API, behind sign-in
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
      className={cn("shrink-0 rounded-full bg-muted object-cover", className)}
      style={style}
    />
  );
}
