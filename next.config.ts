import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin tracing root to this folder (even if nested inside another project during local testing).
  outputFileTracingRoot: dirname(fileURLToPath(import.meta.url)),
  // A separate build folder for local production checks, so they don't break a running `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
