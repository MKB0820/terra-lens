#!/usr/bin/env node
/**
 * Playwright webServer entry point: prepare local secrets, build, migrate,
 * seed the demo archive, then run Wrangler on port 8788 for the test run.
 */
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

if (!existsSync(".dev.vars")) {
  copyFileSync(".dev.vars.example", ".dev.vars");
  console.log("[test-server] created .dev.vars from .dev.vars.example");
}

function runNpm(args) {
  const result =
    process.platform === "win32"
      ? spawnSync(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `npm ${args.join(" ")}`], {
          cwd: root,
          stdio: "inherit",
        })
      : spawnSync("npm", args, { cwd: root, stdio: "inherit" });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

runNpm(["run", "build"]);
runNpm(["run", "db:migrate:local"]);
runNpm(["run", "db:seed:local"]);

const child = spawn(
  process.execPath,
  [join(root, "scripts", "local-wrangler.mjs"), "dev", "--port", "8788"],
  // Keep Playwright's output readable; startup/runtime failures still surface on stderr.
  { cwd: root, stdio: ["ignore", "ignore", "inherit"] },
);
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, "SIGTERM");
  process.exit(code ?? 1);
});
