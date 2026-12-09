"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronDownIcon, DownloadIcon, LogOutIcon, MoonIcon, PlusSquareIcon, ShareIcon, ShieldCheckIcon, SunIcon, UserRoundIcon } from "lucide-react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useState } from "react";
import { Avatar } from "@/components/core/avatar";
import { useInstall } from "@/components/core/pwa";
import { buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api, signOut } from "@/lib/core/client";
import type { MeResponse } from "@/lib/core/profile-types";
import { cn } from "@/lib/utils";

export const ME_KEY = ["core", "me"] as const;

/** My profile. Shared by the menu and the profile page. */
export function useMe() {
  return useQuery({ queryKey: ME_KEY, queryFn: () => api<MeResponse>("/api/members/me"), staleTime: 60_000 });
}

interface MenuMember {
  id: string;
  name: string;
  email?: string | null;
  is_admin: boolean;
}

/**
 * The person menu, top right on every screen: their picture and name; opens to their profile, the
 * admin panel (admins), dark mode and sign out.
 */
export function ProfileMenu({ me, items, className }: { me: MenuMember; items?: React.ReactNode; className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const q = useMe();
  const data = q.data;
  const version = data ? data.avatarVersion : undefined;
  const install = useInstall();
  const [iosHelp, setIosHelp] = useState(false);

  return (
    <div className={cn("flex items-center gap-1", className)}>
      {me.is_admin && (
        <a href="/admin" aria-label="Admin panel" title="Admin panel" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "max-sm:hidden")}>
          <ShieldCheckIcon className="text-primary" />
        </a>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Account menu for ${me.name}`}
          className="flex h-9 items-center gap-2 rounded-full text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:border sm:bg-background sm:py-0.5 sm:pr-2 sm:pl-0.5 sm:hover:bg-muted sm:data-popup-open:bg-muted"
        >
          <Avatar memberId={me.id} name={me.name} version={version} size={30} />
          <span className="hidden max-w-28 truncate sm:inline">{me.name}</span>
          <ChevronDownIcon className="size-4 text-muted-foreground max-sm:hidden" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72 p-1.5">
          <DropdownMenuGroup>
            <Link href="/profile" className="flex items-center gap-3 rounded-lg p-2 outline-none hover:bg-muted focus-visible:bg-muted">
              <Avatar memberId={me.id} name={me.name} version={version} size={44} />
              <span className="grid min-w-0 gap-0.5">
                <span className="truncate font-semibold">{me.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {[me.email ?? data?.member.email, me.is_admin ? "Admin" : null].filter(Boolean).join(" · ")}
                </span>
              </span>
            </Link>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => (window.location.href = "/profile")}>
            <UserRoundIcon /> My profile
          </DropdownMenuItem>
          {items}
          {me.is_admin && (
            <DropdownMenuItem onClick={() => (window.location.href = "/admin")}>
              <ShieldCheckIcon /> Admin panel
            </DropdownMenuItem>
          )}
          {(install.state === "prompt" || install.state === "ios") && (
            <DropdownMenuItem onClick={() => (install.state === "prompt" ? void install.install() : setIosHelp(true))}>
              <DownloadIcon /> Install AI Account Tracker
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
            <SunIcon className="hidden dark:block" />
            <MoonIcon className="dark:hidden" /> {resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => void signOut()}>
            <LogOutIcon /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={iosHelp} onOpenChange={setIosHelp}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Install AI Account Tracker</DialogTitle>
            <DialogDescription>It opens full-screen like an app on your home screen.</DialogDescription>
          </DialogHeader>
          <ol className="grid gap-3 text-sm">
            <li className="flex items-center gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted">
                <ShareIcon className="size-4" />
              </span>
              In Safari, tap <strong className="font-medium">Share</strong> at the bottom of the screen.
            </li>
            <li className="flex items-center gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted">
                <PlusSquareIcon className="size-4" />
              </span>
              Choose <strong className="font-medium">Add to Home Screen</strong>, then <strong className="font-medium">Add</strong>.
            </li>
          </ol>
        </DialogContent>
      </Dialog>
    </div>
  );
}
