import { readFileSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// drizzle-kit doesn't read .env.local / .env by itself; check both without adding a dependency.
function fromEnvFile(key: string): string | undefined {
  for (const file of [".env.local", ".env"]) {
    try {
      const line = readFileSync(file, "utf8").split("\n").find((l) => l.startsWith(`${key}=`));
      const val = line?.slice(key.length + 1).trim().replace(/^["']|["']$/g, "");
      if (val) return val;
    } catch {
      // file absent
    }
  }
  return undefined;
}

const url = process.env.DATABASE_URL?.trim() || fromEnvFile("DATABASE_URL");

export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/*/db/schema.ts",
  out: "./drizzle",
  schemaFilter: ["public"],
  dbCredentials: { url: url ?? "" },
  strict: true,
  verbose: true,
});
