"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, ArrowUpRightIcon, ChevronsUpDownIcon, ShieldCheckIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PeopleTab, ADMIN_MEMBERS_KEY } from "@/components/core/admin/people-tab";
import { HEADER_ROW } from "@/components/core/app-header";
import { moduleIcon } from "@/components/core/module-icon";
import { ProfileMenu } from "@/components/core/profile-menu";
import { ListSkeleton } from "@/components/core/states";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ApiError, api } from "@/lib/core/client";
import { MODULES } from "@/lib/core/modules";
import type { AdminMember, AdminMembersResponse } from "@/lib/core/types";
import { cn } from "@/lib/utils";

/** A tab a module adds to the admin panel. The core only knows this shape, never the module itself. */
export interface AdminTab {
  id: string;
  label: string;
  group?: string;
  icon?: React.ComponentType<{ className?: string }>;
  render: (ctx: { members: AdminMember[] }) => React.ReactNode;
}

const CORE_TABS: AdminTab[] = [
  { id: "people", label: "People", group: "Workspace", icon: UsersIcon, render: () => null },
];

const NAV_ITEM = "flex shrink-0 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

function groupTabs(tabs: AdminTab[]): { group: string; tabs: AdminTab[] }[] {
  const out: { group: string; tabs: AdminTab[] }[] = [];
  for (const t of tabs) {
    const g = t.group ?? "More";
    const hit = out.find((x) => x.group === g);
    if (hit) hit.tabs.push(t);
    else out.push({ group: g, tabs: [t] });
  }
  return out;
}

/** Admin panel: People is built in; tracker tabs are supplied by the tracker module (see app/admin). */
export function AdminPanel({ tabs = [], homeHref = "/tracker" }: { tabs?: AdminTab[]; homeHref?: string }) {
  const [tab, setTab] = useState("people");
  const [picker, setPicker] = useState(false);
  const q = useQuery({
    queryKey: ADMIN_MEMBERS_KEY,
    queryFn: () => api<AdminMembersResponse>("/api/admin/members"),
    refetchInterval: 15_000,
    retry: (count, err) => !(err instanceof ApiError && (err.status === 401 || err.status === 403)) && count < 1,
  });

  const header = (right?: React.ReactNode) => (
    <header className="sticky top-0 z-30 border-b bg-background/90 pt-safe pr-safe pl-safe backdrop-blur supports-backdrop-filter:bg-background/75">
      <div className={cn(HEADER_ROW, "h-14 gap-3")}>
        <Link
          href={homeHref}
          className="inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <ArrowLeftIcon className="size-4" /> <span className="max-sm:sr-only">Back to tracker</span>
        </Link>
        <h1 className="mr-auto flex items-center gap-2 text-base font-semibold tracking-tight sm:text-lg">
          <ShieldCheckIcon className="size-5 text-primary" /> Admin panel
        </h1>
        {right}
      </div>
    </header>
  );

  if (q.isPending) {
    return (
      <>
        {header()}
        <main className="mx-auto max-w-7xl px-4 py-6"><ListSkeleton rows={6} /></main>
      </>
    );
  }

  if (q.isError) {
    const denied = q.error instanceof ApiError && q.error.status === 403;
    return (
      <>
        {header()}
        <main className="mx-auto flex max-w-6xl justify-center px-4 py-16">
          <div className="max-w-md rounded-xl border bg-card p-6 text-sm">
            <h2 className="mb-2 font-semibold">{denied ? "Admins only" : "Couldn't load the admin panel"}</h2>
            <p className="text-muted-foreground">
              {denied ? "This page is for admins. Ask one of them if you need something changed." : q.error.message}
            </p>
            <div className="mt-4 flex gap-2">
              <Link href={homeHref} className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm font-medium hover:bg-muted">
                Back to tracker
              </Link>
              {!denied && (
                <Button onClick={() => void q.refetch()} size="sm">
                  Try again
                </Button>
              )}
            </div>
          </div>
        </main>
      </>
    );
  }

  const data = q.data;
  const all = [...CORE_TABS, ...tabs];
  const current = all.find((t) => t.id === tab) ?? all[0];
  const groups = groupTabs(all);
  return (
    <>
      {header(<ProfileMenu me={{ ...data.me, is_admin: true }} />)}
      <main className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 pb-safe md:flex-row md:items-start md:gap-6 md:py-6">
        <button
          type="button"
          onClick={() => setPicker(true)}
          aria-haspopup="dialog"
          className="flex h-11 items-center gap-2.5 rounded-xl border bg-card px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/60 md:hidden"
        >
          {current.icon && <current.icon className="size-4 text-primary" />}
          <span className="flex-1 text-left">{current.label}</span>
          <span className="text-xs font-normal text-muted-foreground">{current.group}</span>
          <ChevronsUpDownIcon className="size-4 text-muted-foreground" />
        </button>
        <Sheet open={picker} onOpenChange={setPicker}>
          <SheetContent side="bottom" className="gap-0 px-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <SheetHeader className="px-3 pt-4 pb-1">
              <SheetTitle>Admin sections</SheetTitle>
              <SheetDescription className="sr-only">Pick a section of the admin panel.</SheetDescription>
            </SheetHeader>
            <div className="grid gap-3">
              {groups.map((g) => (
                <div key={g.group} className="grid gap-0.5">
                  <p className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">{g.group}</p>
                  {g.tabs.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      aria-current={t.id === current.id ? "page" : undefined}
                      onClick={() => {
                        setTab(t.id);
                        setPicker(false);
                      }}
                      className={cn("flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px]", t.id === current.id ? "bg-accent font-medium text-accent-foreground" : "active:bg-muted")}
                    >
                      {t.icon && <t.icon className={cn("size-[18px]", t.id === current.id ? "text-primary" : "text-muted-foreground")} />}
                      {t.label}
                    </button>
                  ))}
                </div>
              ))}
              <div className="grid gap-0.5 border-t pt-2">
                {MODULES.map((m) => {
                  const Icon = moduleIcon(m.id);
                  return (
                    <Link key={m.id} href={m.href} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] active:bg-muted">
                      <Icon className="size-[18px] text-muted-foreground" />
                      <span className="flex-1">{m.short}</span>
                      <ArrowUpRightIcon className="size-4 text-muted-foreground" />
                    </Link>
                  );
                })}
              </div>
            </div>
          </SheetContent>
        </Sheet>

        <nav aria-label="Admin sections" className="shrink-0 max-md:hidden md:sticky md:top-20 md:w-52">
          <div className="flex flex-col gap-5">
            {groups.map((g) => (
              <div key={g.group} className="flex gap-1 md:flex-col md:gap-0.5">
                <p className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">{g.group}</p>
                {g.tabs.map((t) => {
                  const Icon = t.icon;
                  const active = t.id === current.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        NAV_ITEM,
                        active ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                      )}
                    >
                      {Icon && <Icon className="size-4 shrink-0" />}
                      {t.label}
                    </button>
                  );
                })}
              </div>
            ))}
            <div className="flex gap-1 border-l pl-1 md:flex-col md:gap-0.5 md:border-t md:border-l-0 md:pt-4 md:pl-0">
              {MODULES.map((m) => {
                const Icon = moduleIcon(m.id);
                return (
                  <Link key={m.id} href={m.href} className={cn(NAV_ITEM, "group text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
                    <Icon className="size-4 shrink-0" />
                    <span className="flex-1">{m.short}</span>
                    <ArrowUpRightIcon className="size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-60" />
                  </Link>
                );
              })}
            </div>
          </div>
        </nav>
        <section aria-label={current.label} className="min-w-0 flex-1">
          {current.id === "people" ? <PeopleTab data={data} /> : current.render({ members: data.members })}
        </section>
      </main>
    </>
  );
}
