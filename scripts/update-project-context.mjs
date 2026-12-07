#!/usr/bin/env node
/**
 * Refresh the auto-generated inventory inside PROJECT_CONTEXT.md.
 *
 * The hand-written parts of PROJECT_CONTEXT.md stay untouched. Only the block
 * between AUTO-CONTEXT:START and AUTO-CONTEXT:END is replaced.
 *
 * Usage:
 *   node scripts/update-project-context.mjs            # write the block
 *   node scripts/update-project-context.mjs --check    # exit 1 when stale
 *   node scripts/update-project-context.mjs --staged   # pre-commit helper
 */
import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONTEXT_FILE = path.join(ROOT, "PROJECT_CONTEXT.md");
const START = "<!-- AUTO-CONTEXT:START -->";
const END = "<!-- AUTO-CONTEXT:END -->";
const SKIP_DIRS = new Set([
  ".git",
  ".next",
  "node_modules",
  "backups",
  "out",
  "build",
  "public",
]);

const args = new Set(process.argv.slice(2));
const checkOnly = args.has("--check");
const stagedOnly = args.has("--staged");
// `--soft` is used by the predev/prebuild hooks: a context-refresh failure
// must never stop the developer from starting or building the app.
const soft = args.has("--soft");

function byText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

function readJson(file) {
  return fs.readFile(file, "utf8").then((raw) => JSON.parse(raw));
}

function git(argsList) {
  try {
    return execFileSync("git", argsList, {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

async function walk(dir, files = []) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  entries.sort((a, b) => byText(a.name, b.name));
  for (const entry of entries) {
    if (entry.name.startsWith(".") && entry.name !== ".githooks") {
      if (SKIP_DIRS.has(entry.name)) continue;
    }
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, files);
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

function appPath(file) {
  const withoutRoot = rel(file)
    .replace(/^src\/app/, "")
    .replace(/\/(page|route|layout|loading|error)\.tsx?$/, "");
  if (!withoutRoot) return "/";
  return withoutRoot.replace(/\[([^\]]+)\]/g, ":$1");
}

function methodsIn(source) {
  const methods = new Set();
  for (const match of source.matchAll(
    /\bexport\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g,
  )) {
    methods.add(match[1]);
  }
  return [...methods].sort(byText);
}

function modelInfo(file, source) {
  const model = source.match(
    /mongoose\.model(?:<[^>]*>)?\(\s*["']([^"']+)["']/,
  );
  const collection = source.match(/collection:\s*["']([^"']+)["']/);
  return {
    model: model?.[1] ?? path.basename(file, ".ts"),
    collection: collection?.[1] ?? "",
  };
}

function envVars(source) {
  const found = new Set();
  for (const match of source.matchAll(
    /process\.env(?:\.([A-Z][A-Z0-9_]*)|\[\s*["']([A-Z][A-Z0-9_]*)["']\s*\])/g,
  )) {
    found.add(match[1] || match[2]);
  }
  return found;
}

function escapeCell(value) {
  return String(value).replace(/\|/g, "\\|");
}

function table(headers, rows) {
  const out = [
    `| ${headers.map(escapeCell).join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
  ];
  for (const row of rows) {
    out.push(`| ${row.map(escapeCell).join(" | ")} |`);
  }
  return out.join("\n");
}

function stripVolatile(block) {
  return block
    .replace(/^- \*\*Source commit:\*\*.*$/gm, "")
    .replace(/^- \*\*Generated at:\*\*.*$/gm, "")
    .trim();
}

function extractBlock(text) {
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start === -1 || end === -1 || end < start) return "";
  return text.slice(start, end + END.length);
}

async function stagedFiles() {
  const output = git(["diff", "--cached", "--name-only", "--diff-filter=ACMR"]);
  return output ? output.split("\n").filter(Boolean) : [];
}

function isRelevant(file) {
  return (
    file.startsWith("src/") ||
    file.startsWith("scripts/") ||
    file === "package.json" ||
    file === "next.config.ts" ||
    file === "tsconfig.json"
  );
}

async function buildBlock() {
  const pkg = await readJson(path.join(ROOT, "package.json"));
  const srcFiles = await walk(path.join(ROOT, "src"));
  const scriptFiles = await walk(path.join(ROOT, "scripts"));
  const docsFiles = await walk(path.join(ROOT, "docs"));

  const sources = new Map();
  let srcLines = 0;
  for (const file of srcFiles) {
    const source = await fs.readFile(file, "utf8");
    sources.set(rel(file), source);
    srcLines += source.split("\n").length;
  }

  const apiRoutes = [];
  const pages = [];
  const layouts = [];
  const components = [];
  const libs = [];
  const models = [];
  const otherSource = [];
  const destructive = [];
  const envSet = new Set();

  for (const [file, source] of sources) {
    for (const name of envVars(source)) envSet.add(name);

    if (file.startsWith("src/app/api/") && file.endsWith("/route.ts")) {
      apiRoutes.push({
        endpoint: appPath(path.join(ROOT, file)),
        methods: methodsIn(source).join(", ") || "—",
        file,
      });
      if (
        /\b(deleteMany|deleteOne|findOneAndDelete|findByIdAndDelete|findOneAndRemove|dropCollection|dropDatabase|replaceOne)\s*\(/.test(
          source,
        )
      ) {
        destructive.push({
          endpoint: appPath(path.join(ROOT, file)),
          methods: methodsIn(source).join(", ") || "—",
          file,
        });
      }
    } else if (file.endsWith("/page.tsx")) {
      pages.push({ route: appPath(path.join(ROOT, file)), file });
    } else if (/\/(layout|loading|error)\.tsx$/.test(file)) {
      layouts.push({ route: appPath(path.join(ROOT, file)), file });
    } else if (file.startsWith("src/components/")) {
      components.push(file);
    } else if (file.startsWith("src/lib/") || file.startsWith("src/features/")) {
      libs.push(file);
    } else if (file.startsWith("src/models/") && file.endsWith(".ts")) {
      const info = modelInfo(path.join(ROOT, file), source);
      models.push({ ...info, file });
    } else if (
      file.startsWith("src/") &&
      (file.endsWith(".ts") || file.endsWith(".tsx"))
    ) {
      otherSource.push(file);
    }
  }

  apiRoutes.sort((a, b) => byText(a.endpoint, b.endpoint));
  pages.sort((a, b) => byText(a.route, b.route));
  layouts.sort((a, b) => byText(a.route, b.route));
  components.sort(byText);
  libs.sort(byText);
  models.sort((a, b) => byText(a.model, b.model));
  otherSource.sort(byText);
  destructive.sort((a, b) => byText(a.endpoint, b.endpoint));

  const npmScripts = pkg.scripts ?? {};
  const scriptRows = scriptFiles.map((file) => {
    const name = rel(file);
    const owners = Object.entries(npmScripts)
      .filter(([, command]) => String(command).includes(name.split("/").pop()))
      .map(([key]) => `npm run ${key}`);
    return [name, owners.length ? owners.join(", ") : "—"];
  });

  const depRows = Object.entries(pkg.dependencies ?? {}).map(
    ([name, version]) => [name, version],
  );
  const devDepRows = Object.entries(pkg.devDependencies ?? {}).map(
    ([name, version]) => [name, version],
  );
  const npmRows = Object.entries(npmScripts).map(([name, command]) => [
    name,
    `\`${command}\``,
  ]);

  const commit = git(["rev-parse", "--short", "HEAD"]) || "unknown";
  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]) || "unknown";
  const generatedAt = new Date().toISOString();

  const parts = [];
  parts.push(START);
  parts.push(
    "> **Auto-generated inventory — do not edit this block by hand.**",
  );
  parts.push(
    "> Run `npm run context:update` after adding or removing routes, models, pages, components, scripts, or environment variables. `npm run context:check` fails when this block is stale.",
  );
  parts.push("");
  parts.push(`- **Source commit:** \`${commit}\` (branch \`${branch}\`)`);
  parts.push(`- **Generated at:** \`${generatedAt}\``);
  parts.push(
    `- **Package:** \`${pkg.name}@${pkg.version}\` · Node \`${pkg.engines?.node ?? "not pinned"}\``,
  );
  parts.push(
    `- **Source size:** ${srcFiles.length} files / ${srcLines.toLocaleString("en-US")} lines under \`src/\`; ${docsFiles.length} docs; ${scriptFiles.length} scripts.`,
  );
  parts.push("");

  parts.push("### Stack (from package.json)");
  parts.push("");
  parts.push(table(["Dependency", "Version"], depRows));
  parts.push("");
  parts.push("**Dev dependencies**");
  parts.push("");
  parts.push(table(["Dependency", "Version"], devDepRows));
  parts.push("");

  parts.push(`### API Routes (${apiRoutes.length})`);
  parts.push("");
  parts.push(
    table(
      ["Methods", "Endpoint", "File"],
      apiRoutes.map((item) => [item.methods, `\`${item.endpoint}\``, `\`${item.file}\``]),
    ),
  );
  parts.push("");

  parts.push(`### App Pages (${pages.length})`);
  parts.push("");
  parts.push(
    table(
      ["Route", "File"],
      pages.map((item) => [`\`${item.route}\``, `\`${item.file}\``]),
    ),
  );
  parts.push("");

  parts.push(`### Layouts / loading / error files (${layouts.length})`);
  parts.push("");
  parts.push(
    table(
      ["Route", "File"],
      layouts.map((item) => [`\`${item.route}\``, `\`${item.file}\``]),
    ),
  );
  parts.push("");

  parts.push(`### Mongoose Models (${models.length})`);
  parts.push("");
  parts.push(
    table(
      ["Model", "Collection", "File"],
      models.map((item) => [
        item.model,
        item.collection || "Mongoose default",
        `\`${item.file}\``,
      ]),
    ),
  );
  parts.push("");

  parts.push(`### Server Libraries & Feature Modules (${libs.length})`);
  parts.push("");
  parts.push(libs.map((file) => `- \`${file}\``).join("\n"));
  parts.push("");

  parts.push(`### Client / Shared Components (${components.length})`);
  parts.push("");
  parts.push(components.map((file) => `- \`${file}\``).join("\n"));
  parts.push("");

  parts.push(`### Other Source Files (${otherSource.length})`);
  parts.push("");
  parts.push(
    otherSource.map((file) => `- \`${file}\``).join("\n") || "- None",
  );
  parts.push("");

  parts.push(`### Scripts (${scriptFiles.length})`);
  parts.push("");
  parts.push(table(["File", "NPM entry point"], scriptRows));
  parts.push("");

  parts.push(`### NPM Scripts (${npmRows.length})`);
  parts.push("");
  parts.push(table(["Script", "Command"], npmRows));
  parts.push("");

  parts.push("### Environment variables referenced in source");
  parts.push("");
  parts.push(
    [...envSet]
      .sort(byText)
      .map((name) => `- \`${name}\``)
      .join("\n") || "- None",
  );
  parts.push("");

  parts.push(
    `### Destructive / record-deleting API routes (${destructive.length})`,
  );
  parts.push("");
  parts.push(
    destructive.length
      ? destructive
          .map(
            (item) =>
              `- \`${item.methods} ${item.endpoint}\` — \`${item.file}\``,
          )
          .join("\n")
      : "- None detected.",
  );
  parts.push("");
  parts.push(
    "> Delete-capable routes must only be called with explicit user approval and a verified backup. Never run them against production from an automated agent.",
  );
  parts.push(END);

  return parts.join("\n");
}

async function ensureContextFile() {
  try {
    return await fs.readFile(CONTEXT_FILE, "utf8");
  } catch {
    return [
      "# PROJECT CONTEXT — RCLD Islampur ERP",
      "",
      "> Read this file first. The auto-generated inventory below is refreshed by",
      "> `npm run context:update`; hand-written rules live outside the markers.",
      "",
      START,
      END,
      "",
    ].join("\n");
  }
}

async function main() {
  if (stagedOnly) {
    const files = await stagedFiles();
    if (!files.some(isRelevant)) {
      process.exit(0);
    }
  }

  const block = await buildBlock();
  const existing = await ensureContextFile();
  const existingBlock = extractBlock(existing);

  if (checkOnly) {
    if (!existingBlock) {
      console.error(
        "PROJECT_CONTEXT.md is missing the AUTO-CONTEXT markers. Run: npm run context:update",
      );
      process.exit(1);
    }
    if (stripVolatile(existingBlock) !== stripVolatile(block)) {
      console.error(
        "PROJECT_CONTEXT.md is stale. Run: npm run context:update",
      );
      process.exit(1);
    }
    console.log("PROJECT_CONTEXT.md is up to date.");
    return;
  }

  if (existingBlock && stripVolatile(existingBlock) === stripVolatile(block)) {
    console.log("PROJECT_CONTEXT.md is already up to date.");
    if (stagedOnly) process.exit(0);
    return;
  }

  let updated;
  if (existingBlock) {
    updated = existing.replace(existingBlock, () => block);
  } else {
    updated = `${existing.trimEnd()}\n\n${block}\n`;
  }

  const temp = `${CONTEXT_FILE}.tmp`;
  await fs.writeFile(temp, updated, "utf8");
  await fs.rename(temp, CONTEXT_FILE);
  console.log("PROJECT_CONTEXT.md auto-inventory updated.");

  if (stagedOnly) {
    try {
      execFileSync("git", ["add", "--", "PROJECT_CONTEXT.md"], {
        cwd: ROOT,
        stdio: "ignore",
      });
    } catch {
      console.error("Could not stage PROJECT_CONTEXT.md automatically.");
    }
  }
}

main().catch((error) => {
  if (soft) {
    console.warn(
      "Could not refresh PROJECT_CONTEXT.md; continuing anyway. Run `npm run context:update` to see the details.",
    );
    console.warn(error instanceof Error ? error.message : error);
    return;
  }
  console.error("Failed to update project context:", error);
  process.exit(1);
});
