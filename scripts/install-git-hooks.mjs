#!/usr/bin/env node
/**
 * Opt-in Git hook installer. Enables the tracked .githooks/pre-commit hook so
 * PROJECT_CONTEXT.md is refreshed whenever routes, models, pages or scripts are
 * committed.
 *
 * This script never overwrites an existing hooksPath configured by the user.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(args, options = {}) {
  return execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: options.quiet ? ["ignore", "pipe", "ignore"] : "inherit",
  }).trim();
}

try {
  run(["rev-parse", "--git-dir"], { quiet: true });
} catch {
  console.log("Not a Git repository — skipping hook installation.");
  process.exit(0);
}

let current = "";
try {
  current = run(["config", "--get", "core.hooksPath"], { quiet: true });
} catch {
  current = "";
}

if (current && current !== ".githooks") {
  console.log(
    `Skipped: core.hooksPath is already set to "${current}". ` +
      "Point it at .githooks manually if you want this hook.",
  );
  process.exit(0);
}

execFileSync("git", ["config", "core.hooksPath", ".githooks"], {
  cwd: ROOT,
  stdio: "inherit",
});
console.log(
  "Git hooks enabled. PROJECT_CONTEXT.md will refresh before each commit.",
);
