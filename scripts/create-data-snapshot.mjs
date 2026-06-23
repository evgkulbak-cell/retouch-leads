#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const defaultOutput = "artifacts/retouch-leads-data-snapshot.tar.gz";
const defaultDataDir = "data";
const snapshotFiles = [
  "leads.json",
  "source-runs.json",
  "disabled-sources.json",
  "lead-feedback.jsonl"
];

function parseArgs(argv) {
  const result = {
    dataDir: defaultDataDir,
    output: defaultOutput,
    printManifest: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--print-manifest") {
      result.printManifest = true;
      continue;
    }

    if (arg === "--data-dir") {
      const value = argv[index + 1];
      if (!value) {
        throw new Error("--data-dir requires a project-relative path");
      }
      result.dataDir = value;
      index += 1;
      continue;
    }

    if (arg.startsWith("--data-dir=")) {
      result.dataDir = arg.slice("--data-dir=".length);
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
    projectRelativePath === ".." ||
    projectRelativePath.startsWith(`..${sep}`) ||
    isAbsolute(projectRelativePath)
  ) {
    throw new Error(`${label} must be inside the project directory`);
  }

  return {
    absolutePath,
    relativePath: toRelativePath(projectRelativePath)
  };
}

function buildManifest(dataDir) {
  const dataTarget = ensureInsideProject(dataDir, "data-dir");
  const files = [];

  for (const fileName of snapshotFiles) {
    const absolutePath = resolve(dataTarget.absolutePath, fileName);
    if (existsSync(absolutePath)) {
      files.push({
        sourceAbsolutePath: absolutePath,
        archivePath: `data/${fileName}`
      });
    }
  }

  if (files.length === 0) {
    throw new Error("Data snapshot manifest is empty; no allowlisted data files exist");
  }

  return {
    dataDir: dataTarget.relativePath,
    files
  };
}

function printManifest(manifest, output) {
  const lines = [
    "Data snapshot manifest",
    `Data dir: ${manifest.dataDir}`,
    `Output: ${output}`,
    `Files: ${manifest.files.length}`,
    "This snapshot is read-only and includes only lead/source/feedback state, not runtime pid/lock/manifests.",
    "",
    ...manifest.files.map((file) => `- ${file.archivePath}`)
  ];

  console.log(lines.join("\n"));
}

function createArchive(manifest, output) {
  const outputTarget = ensureInsideProject(output, "output");
  const stagingDir = mkdtempSync(resolve(root, ".tmp-data-snapshot-"));

  try {
    for (const file of manifest.files) {
      const destination = resolve(stagingDir, file.archivePath);
      mkdirSync(dirname(destination), { recursive: true });
      copyFileSync(file.sourceAbsolutePath, destination);
    }

    mkdirSync(dirname(outputTarget.absolutePath), { recursive: true });

    const result = spawnSync("tar", ["-czf", outputTarget.absolutePath, "-C", stagingDir, "data"], {
      cwd: root,
      encoding: "utf8"
    });

    if (result.status !== 0) {
      const details = [result.stdout, result.stderr].filter(Boolean).join("\n");
      throw new Error(details || "tar failed");
    }

    console.log(`Data snapshot created: ${outputTarget.relativePath}`);
    console.log(`Files: ${manifest.files.length}`);
    console.log("Included only: leads.json, source-runs.json, disabled-sources.json, lead-feedback.jsonl");
  } finally {
    rmSync(stagingDir, { recursive: true, force: true });
  }
}

function printHelp() {
  console.log(
    [
      "Usage: node scripts/create-data-snapshot.mjs [--print-manifest] [--data-dir <path>] [--output <path>]",
      "",
      "Creates a read-only production data snapshot archive.",
      "Only allowlisted lead/source/feedback state files are included.",
      "Runtime files such as bot-runtime.json, locks, pid files, logs, and LaunchAgent plist files are excluded."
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
  const manifest = buildManifest(args.dataDir);

  if (args.printManifest) {
    printManifest(manifest, output);
  } else {
    createArchive(manifest, output);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
