#!/usr/bin/env node
import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const outputPath = ".tmp-deploy-bundle-test/retouch-leads-deploy-bundle.tar.gz";
const absoluteOutputPath = resolve(root, outputPath);

function runNode(args) {
  return spawnSync(process.execPath, args, {
    cwd: root,
    encoding: "utf8"
  });
}

function failOutput(result) {
  return [result.stdout, result.stderr].filter(Boolean).join("\n");
}

function parseManifest(stdout) {
  return stdout
    .split(/\r?\n/)
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2));
}

function assertNoForbiddenFiles(paths) {
  const exactForbidden = new Set([".env", ".env.local"]);
  const forbiddenPrefixes = [
    ".git/",
    ".tmp-",
    "artifacts/",
    "coverage/",
    "data/",
    "dist/",
    "logs/",
    "node_modules/"
  ];

  for (const path of paths) {
    assert.equal(exactForbidden.has(path), false, `bundle must not include ${path}`);
    assert.equal(
      forbiddenPrefixes.some((prefix) => path.startsWith(prefix)),
      false,
      `bundle must not include ${path}`
    );
    assert.equal(path.includes("/node_modules/"), false, `bundle must not include ${path}`);
    assert.equal(path.includes("/dist/"), false, `bundle must not include ${path}`);
  }
}

try {
  rmSync(resolve(root, ".tmp-deploy-bundle-test"), { recursive: true, force: true });

  const manifestResult = runNode(["scripts/create-deploy-bundle.mjs", "--print-manifest", "--output", outputPath]);
  assert.equal(manifestResult.status, 0, failOutput(manifestResult));
  assert.equal(manifestResult.stderr, "");

  const manifestPaths = parseManifest(manifestResult.stdout);
  assert.ok(manifestPaths.length > 20, "bundle manifest should list concrete project files");

  for (const requiredPath of [
    ".dockerignore",
    ".env.example",
    "Dockerfile",
    "README.md",
    "package-lock.json",
    "package.json",
    "tsconfig.base.json",
    "apps/api/package.json",
    "apps/api/src/server.ts",
    "apps/bot/package.json",
    "apps/bot/src/index.ts",
    "apps/web/package.json",
    "apps/web/index.html",
    "deploy/docker-compose.prod.yml",
    "deploy/env.production.example",
    "deploy/systemd/retouch-leads.service",
    "scripts/run-bot-stack-prod.mjs",
    "scripts/production-readiness.mjs",
    "docs/superpowers/plans/2026-06-23-retouch-leads-launch-ready.md",
    "docs/superpowers/specs/2026-06-23-retouch-leads-launch-ready-design.md"
  ]) {
    assert.ok(manifestPaths.includes(requiredPath), `manifest should include ${requiredPath}`);
  }

  assertNoForbiddenFiles(manifestPaths);

  const createResult = runNode(["scripts/create-deploy-bundle.mjs", "--output", outputPath]);
  assert.equal(createResult.status, 0, failOutput(createResult));
  assert.equal(createResult.stderr, "");
  assert.ok(existsSync(absoluteOutputPath), "bundle archive should be created");
  assert.match(createResult.stdout, /Deploy bundle created:/);

  const listResult = spawnSync("tar", ["-tzf", absoluteOutputPath], {
    cwd: root,
    encoding: "utf8"
  });
  assert.equal(listResult.status, 0, failOutput(listResult));

  const archivePaths = listResult.stdout
    .split(/\r?\n/)
    .map((line) => line.replace(/^\.\//, "").replace(/\/$/, ""))
    .filter(Boolean);

  assert.ok(archivePaths.includes("package.json"), "archive should include package.json");
  assert.ok(archivePaths.includes("deploy/docker-compose.prod.yml"), "archive should include compose deploy file");
  assert.ok(archivePaths.includes("apps/api/src/server.ts"), "archive should include API source");
  assertNoForbiddenFiles(archivePaths);
} finally {
  rmSync(resolve(root, ".tmp-deploy-bundle-test"), { recursive: true, force: true });
}

console.log("deploy bundle tests ok");
