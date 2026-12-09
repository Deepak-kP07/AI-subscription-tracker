// Runs before `npm run dev` (see "predev" in package.json).
//
// Two `next dev` servers in one folder share the same .next build directory and overwrite each
// other's files. The page then loads but its JavaScript and CSS files 404 ("Loading accounts…"
// forever). So refuse to start a second one and say where the first one is.
import { execFileSync } from "node:child_process";
import path from "node:path";

if (process.platform === "win32") process.exit(0); // `ps` isn't available; skip the check

const nextBin = path.join(process.cwd(), "node_modules", ".bin", "next");
let lines = [];
try {
  lines = execFileSync("ps", ["-axo", "pid=,command="], { encoding: "utf8" }).split("\n");
} catch {
  process.exit(0); // can't tell; don't block
}

const others = lines
  .map((l) => l.trim().match(/^(\d+)\s+(.*)$/))
  .filter((m) => m && Number(m[1]) !== process.pid && m[2].includes(`${nextBin} dev`));

if (others.length > 0) {
  const pids = others.map((m) => m[1]).join(", ");
  console.error(
    `\nA dev server for this project is already running (pid ${pids}).\n` +
      `Open the address it printed (usually http://localhost:3000) and use that one.\n` +
      `To restart it, stop it first (Ctrl+C in its terminal), then run npm run dev again.\n` +
      `Running two at once breaks the page: it loads, then its script files 404.\n`,
  );
  process.exit(1);
}
