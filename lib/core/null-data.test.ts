import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/core/client";
import { restoreCache, serverReachable } from "@/lib/core/offline";

const answer = (body: string, status = 200) => vi.fn(async () => new Response(body, { status, headers: { "Content-Type": "application/json" } }));

describe("api: an answer that didn't arrive", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("fails a read instead of handing back null", async () => {
    vi.stubGlobal("fetch", answer('{"accounts":[],"cou'));
    await expect(api("/api/tracker/board")).rejects.toBeInstanceOf(ApiError);
    vi.stubGlobal("fetch", answer("null"));
    await expect(api("/api/tracker/board")).rejects.toThrow(/didn't arrive in full/);
  });
  it("still returns what a good read sends", async () => {
    vi.stubGlobal("fetch", answer('{"accounts":[]}'));
    await expect(api("/api/tracker/board")).resolves.toEqual({ accounts: [] });
  });
  it("doesn't fail a write whose answer was cut off: it was saved", async () => {
    vi.stubGlobal("fetch", answer('{"id":'));
    await expect(api("/api/tracker/accounts/x/usage", { body: { usage_pct: 50 } })).resolves.toBeNull();
  });
});

describe("restoreCache", () => {
  it("drops saved queries with no data and keeps the rest, including paused mutations", () => {
    const saved = {
      timestamp: 1, buster: "1",
      clientState: {
        queries: [
          { queryKey: ["tracker", "board"], queryHash: "q", state: { status: "success", data: null } },
          { queryKey: ["core", "me"], queryHash: "s", state: { status: "success", data: { member: {} } } },
        ],
        mutations: [{ mutationKey: ["outbox"], state: { isPaused: true, variables: { label: "Saved" } } }],
      },
    };
    const out = restoreCache(JSON.stringify(saved));
    expect(out.clientState.queries.map((q) => q.queryHash)).toEqual(["s"]);
    expect(out.clientState.mutations).toHaveLength(1);
  });
});

describe("serverReachable", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("trusts the server, not the browser: any answer short of a server error means online", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    await expect(serverReachable()).resolves.toBe(true);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    await expect(serverReachable()).resolves.toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(serverReachable()).resolves.toBe(false);
  });
});
