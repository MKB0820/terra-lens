#!/usr/bin/env node
/**
 * Hermetic local Wrangler runner.
 *
 * Keeps Miniflare's disposable runtime files and persistent local state inside
 * `.wrangler/` so `npm run dev` works reliably even on machines where child
 * processes cannot create directories in the OS temp folder. It also pins
 * `--persist-to .wrangler/state` so migrations, seeds and `wrangler dev` all
 * address the same local D1 / R2 / Images data.
 *
 * Usage: node scripts/local-wrangler.mjs dev --port 8787
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("Usage: node scripts/local-wrangler.mjs <wrangler args...>");
  process.exit(2);
}

const tmpDir = join(root, ".wrangler", "tmp");
const stateDir = join(root, ".wrangler", "state");
mkdirSync(tmpDir, { recursive: true });
mkdirSync(stateDir, { recursive: true });

const env = {
  ...process.env,
  TEMP: tmpDir,
  TMP: tmpDir,
  TMPDIR: tmpDir,
};

const isDev = args[0] === "dev";
const isLocalD1 =
  args[0] === "d1" && (args.includes("--local") || args.includes("-l"));
const finalArgs = [...args];
if ((isDev || isLocalD1) && !finalArgs.includes("--persist-to")) {
  finalArgs.push("--persist-to", stateDir);
}

const wranglerBin = join(
  root,
  "node_modules",
  "wrangler",
  "bin",
  "wrangler.js",
);
const child = spawn(process.execPath, [wranglerBin, ...finalArgs], {
  cwd: root,
  env,
  stdio: "inherit",
  windowsHide: false,
});

child.on("error", (error) => {
  console.error("Failed to start Wrangler:", error);
  process.exit(1);
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
