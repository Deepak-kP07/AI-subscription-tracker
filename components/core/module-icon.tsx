import { BotIcon, BoxIcon, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  tracker: BotIcon,
};

export function moduleIcon(id: string): LucideIcon {
  return ICONS[id] ?? BoxIcon;
}

export function ModuleIcon({ id, className }: { id: string; className?: string }) {
  const Icon = moduleIcon(id);
  return <Icon className={className} aria-hidden />;
}
