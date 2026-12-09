"use client";

import { BrandMark, ModuleSwitcher } from "@/components/core/module-switcher";
import { ProfileMenu, useMe } from "@/components/core/profile-menu";
import { MODULES, type ModuleAccess, type ModuleId } from "@/lib/core/modules";
import { cn } from "@/lib/utils";

/** The container every header row uses, so the switcher and the icons sit in the same place in every tool. */
export const HEADER_ROW = "mx-auto flex w-full max-w-screen-2xl items-center gap-2 px-4";

/**
 * The one top bar for every tool: the tool switcher on the left, the bell, admin shield and
 * picture menu on the right, always in the same place. A tool can put its own controls just left
 * of the bell (`actions`), add items to the picture menu (`menuItems`), and add a second row,
 * such as its tabs (`children`).
 */
export function AppHeader({
  current,
  me,
  actions,
  menuItems,
  children,
}: {
  current: ModuleId;
  me: ModuleAccess & { id: string; name: string; email?: string | null };
  actions?: React.ReactNode;
  menuItems?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-30 border-b bg-background/90 pt-safe pr-safe pl-safe backdrop-blur supports-backdrop-filter:bg-background/75">
      <div className={cn(HEADER_ROW, "h-14")}>
        <BrandMark className="mr-1" />
        <ModuleSwitcher current={current} me={me} className="mr-auto" />
        {actions}
        <ProfileMenu me={me} items={menuItems} />
      </div>
      {children}
    </header>
  );
}

/** The same header for tools that don't load the member themselves: it reads /api/members/me. */
export function AppHeaderForMe({ current, actions, children }: { current: ModuleId; actions?: React.ReactNode; children?: React.ReactNode }) {
  const q = useMe();
  const d = q.data;
  if (!d) return <div className="h-14 border-b pt-safe box-content" />;
  const access = Object.fromEntries(MODULES.map((m) => [`can_${m.id}`, d.modules.includes(m.id)]));
  const me = { id: d.member.id, name: d.member.name, email: d.member.email, is_admin: d.member.isAdmin, ...access };
  return (
    <AppHeader current={current} me={me} actions={actions}>
      {children}
    </AppHeader>
  );
}
