import { describe, expect, it } from "vitest";
import { canUse, homeFor, MODULES, modulesFor, type ModuleAccess } from "./modules";

// Written against whatever modules are registered, so removing a module needs no change here.
const flags = (on: (id: string) => boolean): ModuleAccess =>
  ({ is_admin: false, ...Object.fromEntries(MODULES.map((m) => [`can_${m.id}`, on(m.id)])) }) as ModuleAccess;

describe("module access", () => {
  it("gives admins every module, whatever their flags say", () => {
    expect(modulesFor({ ...flags(() => false), is_admin: true }).map((m) => m.id)).toEqual(MODULES.map((m) => m.id));
  });
  it("falls back to each module's default before the access columns exist", () => {
    for (const m of MODULES) expect(canUse({ is_admin: false }, m.id)).toBe(m.defaultOn);
  });
  it("follows the flags for everyone else", () => {
    for (const m of MODULES) {
      const only = flags((id) => id === m.id);
      expect(modulesFor(only).map((x) => x.id)).toEqual([m.id]);
      expect(homeFor(only)).toBe(m.href);
    }
  });
  it("sends a person with everything to the first module, and a person with nothing nowhere", () => {
    expect(homeFor(flags(() => true))).toBe(MODULES[0].href);
    expect(homeFor(flags(() => false))).toBeNull();
  });
});
