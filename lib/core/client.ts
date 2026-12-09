// Browser-side fetch helper for our own API routes.

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Ends the session and returns to the login page. */
export async function signOut() {
  try {
    await fetch("/auth/signout", { method: "POST" });
  } catch {
    // offline: still clear this device and leave
  }
  try {
    // Nothing of this person's stays on a shared phone: saved data, waiting changes, saved pages.
    const { clearDeviceData } = await import("@/lib/core/offline");
    await clearDeviceData();
  } finally {
    window.location.href = "/login";
  }
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? (init?.body === undefined ? "GET" : "POST"),
    headers: init?.body === undefined ? undefined : { "Content-Type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  let data: unknown = null;
  let unreadable = false;
  try {
    data = await res.json();
  } catch {
    // Non-JSON (a proxy error page), or the body was cut off: the phone went to the dialer or lost
    // signal mid-download.
    unreadable = true;
  }
  // A success we couldn't read is a failure, never `null` data: screens would crash on it, and the
  // offline cache would keep it, crashing the screen again after every reload.
  // Reads only: a write that succeeded but whose answer was cut off was still saved, and an error
  // would make people log the call twice.
  const read = (init?.method ?? (init?.body === undefined ? "GET" : "POST")) === "GET";
  if (read && res.ok && (unreadable || data === null) && res.status !== 204) {
    throw new ApiError("The answer from the server didn't arrive in full. Check your signal and try again.", 0);
  }
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && window.location.pathname !== "/login") {
      window.location.href = "/login";
    }
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}
