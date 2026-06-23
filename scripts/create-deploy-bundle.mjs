#!/usr/bin/env node
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const defaultOutput = "artifacts/retouch-leads-deploy-bundle.tar.gz";

const includeRoots = [
  ".dockerignore",
  ".env.example",
  ".gitignore",
  "Dockerfile",
  "README.md",
  "docker-compose.yml",
  "render.yaml",
  "package-lock.json",
  "package.json",
  "tsconfig.base.json",
  "apps/api/package.json",
  "apps/api/tsconfig.json",
  "apps/api/src",
  "apps/bot/package.json",
  "apps/bot/tsconfig.json",
  "apps/bot/src",
  "apps/web/index.html",
  "apps/web/package.json",
  "apps/web/tsconfig.json",
  "apps/web/vite.config.ts",
  "apps/web/src",
  "deploy",
  "docs",
  "scripts"
];

const excludedExact = new Set([".env", ".env.local"]);
const excludedSegments = new Set([".git", ".turbo", ".vite", "artifacts", "coverage", "data", "dist", "logs", "node_modules"]);

function parseArgs(argv) {
  const result = {
    output: defaultOutput,
    printManifest: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--print-manifest") {
      result.printManifest = true;
      continue;
    }

    if (arg === "--output") {
      const value = argv[index + 1];
      if (!value) {
        throw new Error("--output requires a path");
      }
      result.output = value;
      index += 1;
      continue;
    }

    if (arg.startsWith("--output=")) {
      result.output = arg.slice("--output=".length);
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      result.help = true;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return result;
}

function toRelativePath(path) {
  return path.split(sep).join("/");
}

function ensureInsideProject(path, label) {
  const absolutePath = isAbsolute(path) ? resolve(path) : resolve(root, path);
  const projectRelativePath = relative(root, absolutePath);

  if (
    projectRelativePath === "" ||
    projectRelativePath.startsWith(`..${sep}`) ||
    projectRelativePath === ".." ||
    isAbsolute(projectRelativePath)
  ) {
    throw new Error(`${label} must be inside the project directory`);
  }

  return {
    absolutePath,
    relativePath: toRelativePath(projectRelativePath)
  };
}

function isExcluded(relativePath) {
  if (excludedExact.has(relativePath)) {
    return true;
  }

  if (relativePath.startsWith(".tmp-")) {
    return true;
  }

  if (basename(relativePath) === ".DS_Store" || relativePath.endsWith(".log")) {
    return true;
  }

  return relativePath.split("/").some((segment) => excludedSegments.has(segment));
}

function collectFiles(relativeRoot) {
  if (isExcluded(relativeRoot)) {
    return [];
  }

  const absoluteRoot = resolve(root, relativeRoot);
  if (!existsSync(absoluteRoot)) {
    return [];
  }

  const stat = lstatSync(absoluteRoot);
  if (stat.isFile()) {
    return [relativeRoot];
  }

  if (!stat.isDirectory()) {
    return [];
  }

  const files = [];
  for (const entry of readdirSync(absoluteRoot).sort()) {
    const childRelativePath = `${relativeRoot}/${entry}`;
    if (isExcluded(childRelativePath)) {
      continue;
    }
    files.push(...collectFiles(childRelativePath));
  }

  return files;
}

function buildManifest() {
  const manifest = [];
  const seen = new Set();

  for (const includeRoot of includeRoots) {
    for (const path of collectFiles(includeRoot)) {
      if (!seen.has(path)) {
        seen.add(path);
        manifest.push(path);
      }
    }
  }

  manifest.sort();

  const forbidden = manifest.filter(isExcluded);
  if (forbidden.length > 0) {
    throw new Error(`Refusing to include forbidden files:\n${forbidden.map((path) => `- ${path}`).join("\n")}`);
  }

  if (manifest.length === 0) {
    throw new Error("Bundle manifest is empty");
  }

  return manifest;
}

function printManifest(manifest, output) {
  const lines = [
    "Deploy bundle manifest",
    `Output: ${output}`,
    `Files: ${manifest.length}`,
    "",
    ...manifest.map((path) => `- ${path}`)
  ];

  console.log(lines.join("\n"));
}

function createArchive(manifest, output) {
  const outputTarget = ensureInsideProject(output, "output");
  const tempDir = mkdtempSync(resolve(root, ".tmp-deploy-bundle-"));
  const manifestPath = resolve(tempDir, "manifest.txt");

  try {
    mkdirSync(dirname(outputTarget.absolutePath), { recursive: true });
    writeFileSync(manifestPath, `${manifest.join("\n")}\n`);

    const result = spawnSync("tar", ["-czf", outputTarget.absolutePath, "-T", manifestPath], {
      cwd: root,
      encoding: "utf8"
    });

    if (result.status !== 0) {
      const details = [result.stdout, result.stderr].filter(Boolean).join("\n");
      throw new Error(details || "tar failed");
    }

    console.log(`Deploy bundle created: ${outputTarget.relativePath}`);
    console.log(`Files: ${manifest.length}`);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function printHelp() {
  console.log(
    [
      "Usage: node scripts/create-deploy-bundle.mjs [--print-manifest] [--output <path>]",
      "",
      "Creates a source/deploy archive for moving this project to a server.",
      "The bundle excludes secrets, runtime data, logs, build output, node_modules, and git metadata."
    ].join("\n")
  );
}

try {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    process.exit(0);
  }

  const output = ensureInsideProject(args.output, "output").relativePath;
  const manifest = buildManifest();

  if (args.printManifest) {
    printManifest(manifest, output);
  } else {
    createArchive(manifest, output);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
