// What the profile endpoints send. Shared by the server and the screens.
import type { ModuleId } from "@/lib/core/modules";

export interface ProfileResponse {
  member: { id: string; name: string; email: string | null; isAdmin: boolean; isActive: boolean };
  isMe: boolean;
  full: boolean;
  modules: ModuleId[];
  avatarVersion: string | null;
  hasOwnPicture: boolean;
}

export type MeResponse = ProfileResponse;
