// The modules in this standalone app (AI Account Tracker).
// Keeping this list lets the auth gate, landing redirect, and tests stay clean and consistent.

export const MODULES = [
  {
    id: "tracker",
    label: "AI Account Tracker",
    short: "Account tracker",
    href: "/tracker",
    pitch: "see which shared Claude and Cursor accounts are free, who is on each one and how much of the weekly limit is used",
    defaultOn: true,
  },
] as const;

export type ModuleId = (typeof MODULES)[number]["id"];
export type ModuleInfo = (typeof MODULES)[number];

/** The access columns on a member row. */
export interface ModuleAccess {
  is_admin: boolean;
  can_tracker?: boolean | null;
}

export function canUse(member: ModuleAccess, id: ModuleId): boolean {
  const mod = MODULES.find((m) => m.id === id);
  if (!mod) return false;
  if (member.is_admin) return true;
  const flag = member[`can_${id}` as const];
  return flag ?? mod.defaultOn;
}

export function modulesFor(member: ModuleAccess): ModuleInfo[] {
  return MODULES.filter((m) => canUse(member, m.id));
}

/** Where to send someone who opened the app; null when they can use nothing. */
export function homeFor(member: ModuleAccess): string | null {
  return modulesFor(member)[0]?.href ?? null;
}
