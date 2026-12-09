// "Can we reach the server?" Browsers sometimes say they're offline while the internet works (lib/core/offline.ts
// asks here before believing them). Open to all, does no work, and is never cached.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
