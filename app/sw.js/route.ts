// Lightweight offline service worker for the standalone AI Account Tracker.

export const dynamic = "force-static";

const VERSION = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? new Date().toISOString();
const CACHING = process.env.NODE_ENV === "production";

const script = `
const VERSION = ${JSON.stringify(VERSION)};
const CACHING = ${CACHING};
const PAGES = "ai-tracker-pages-v1";
const STATIC = "ai-tracker-static-v1";
const ASSETS = "ai-tracker-assets-v1";
const OFFLINE_URL = "/offline";
const PRECACHE = [OFFLINE_URL, "/manifest.webmanifest", "/brand/logo-256.png", "/icon-192.png", "/favicon.ico"];
const SKIP = [/^\\/api\\//, /^\\/auth\\//, /^\\/login/, /^\\/sw\\.js/];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (CACHING ? caches.open(PAGES).then((c) => c.addAll(PRECACHE)).catch(() => undefined) : Promise.resolve()).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("ai-tracker-") && ![PAGES, STATIC, ASSETS].includes(n)).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function page(request, url) {
  const cache = await caches.open(PAGES);
  const network = fetch(request).then((res) => {
    if (res.ok && !res.redirected && res.type === "basic") cache.put(url.pathname, res.clone());
    return res;
  });
  const saved = await cache.match(url.pathname);
  if (!saved) return network.catch(() => cache.match(OFFLINE_URL));
  const timeout = new Promise((resolve) => setTimeout(() => resolve(saved), 4000));
  return Promise.race([network.catch(() => saved), timeout]);
}

async function cacheFirst(request, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(request, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  const fresh = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => hit);
  return hit || fresh;
}

self.addEventListener("fetch", (event) => {
  if (!CACHING) return;
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (SKIP.some((re) => re.test(url.pathname))) {
    if (request.mode === "navigate") event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;
  if (request.mode === "navigate") return event.respondWith(page(request, url));
  if (url.pathname.startsWith("/_next/static/")) return event.respondWith(cacheFirst(request, STATIC));
  if (["image", "font", "manifest"].includes(request.destination) || /\\.(png|svg|ico|webmanifest|woff2?)$/.test(url.pathname)) {
    return event.respondWith(staleWhileRevalidate(request, ASSETS));
  }
});
`;

export function GET() {
  return new Response(script, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache",
      "Service-Worker-Allowed": "/",
    },
  });
}
