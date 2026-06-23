#!/usr/bin/env node
import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const tempRoot = ".tmp-data-snapshot-test";
const dataDir = `${tempRoot}/data`;
const outputPath = `${tempRoot}/retouch-leads-data-snapshot.tar.gz`;
const absoluteOutputPath = resolve(root, outputPath);

function runNode(args) {
  return spawnSync(process.execPath, args, {
    cwd: root,
    encoding: "utf8"
  });
}

function output(result) {
  return [result.stdout, result.stderr].filter(Boolean).join("\n");
}

function parseManifest(stdout) {
  return stdout
    .split(/\r?\n/)
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2));
}

function assertSnapshotEntries(entries) {
  assert.deepEqual(entries.sort(), [
    "data/disabled-sources.json",
    "data/lead-feedback.jsonl",
    "data/leads.json",
    "data/source-runs.json"
  ]);
}

try {
  rmSync(resolve(root, tempRoot), { recursive: true, force: true });
  mkdirSync(resolve(root, dataDir), { recursive: true });

  writeFileSync(resolve(root, dataDir, "leads.json"), JSON.stringify({ leads: [{ id: "lead_1", announcedAt: "2026-06-23T10:00:00.000Z" }] }));
  writeFileSync(resolve(root, dataDir, "source-runs.json"), JSON.stringify({ sources: [] }));
  writeFileSync(resolve(root, dataDir, "disabled-sources.json"), JSON.stringify({ disabled: ["noisy-source"] }));
  writeFileSync(resolve(root, dataDir, "lead-feedback.jsonl"), `${JSON.stringify({ leadId: "lead_1", action: "good" })}\n`);
  writeFileSync(resolve(root, dataDir, "bot-runtime.json"), JSON.stringify({ pid: 123 }));
  writeFileSync(resolve(root, dataDir, "bot-runtime.lock"), "lock");
  writeFileSync(resolve(root, dataDir, "bot-stack.pid"), "123");
  writeFileSync(resolve(root, dataDir, "ru.retouch-leads.bot.plist"), "<plist />");

  const manifestResult = runNode([
    "scripts/create-data-snapshot.mjs",
    "--print-manifest",
    "--data-dir",
    dataDir,
    "--output",
    outputPath
  ]);
  assert.equal(manifestResult.status, 0, output(manifestResult));
  assert.equal(manifestResult.stderr, "");
  assert.match(manifestResult.stdout, /Data snapshot manifest/);
  assert.match(manifestResult.stdout, /This snapshot is read-only/);
  const manifestEntries = parseManifest(manifestResult.stdout);
  assertSnapshotEntries(manifestEntries);
  assert.equal(manifestEntries.some((entry) => /bot-runtime|bot-stack|plist|lock/.test(entry)), false);

  const createResult = runNode(["scripts/create-data-snapshot.mjs", "--data-dir", dataDir, "--output", outputPath]);
  assert.equal(createResult.status, 0, output(createResult));
  assert.equal(createResult.stderr, "");
  assert.ok(existsSync(absoluteOutputPath), "data snapshot archive should be created");
  assert.match(createResult.stdout, /Data snapshot created:/);
  assert.match(createResult.stdout, /Files: 4/);

  const listResult = spawnSync("tar", ["-tzf", absoluteOutputPath], {
    cwd: root,
    encoding: "utf8"
  });
  assert.equal(listResult.status, 0, output(listResult));
  const archiveEntries = listResult.stdout
    .split(/\r?\n/)
    .map((line) => line.replace(/^\.\//, "").replace(/\/$/, ""))
    .filter(Boolean)
    .filter((line) => line !== "data");
  assertSnapshotEntries(archiveEntries);
} finally {
  rmSync(resolve(root, tempRoot), { recursive: true, force: true });
}

console.log("data snapshot tests ok");
