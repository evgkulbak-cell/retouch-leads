#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const projectRoot = resolve(import.meta.dirname, "..");
const scriptPath = resolve(projectRoot, "scripts", "configure-sources.mjs");
const tempDir = mkdtempSync(resolve(tmpdir(), "retouch-configure-sources-"));
const envFile = resolve(tempDir, "sources.env");
const secret = "fake-secret-for-configure-test";

function run(args, env = {}) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: projectRoot,
    env: {
      ...process.env,
      ...env
    },
    encoding: "utf8"
  });
}

const ok = run(
  ["--source", "brave", "--project-env-file", envFile, "--set", "BRAVE_SEARCH_API_KEY"],
  { BRAVE_SEARCH_API_KEY: secret }
);

assert.equal(ok.status, 0, ok.stderr || ok.stdout);
assert.match(ok.stdout, /Updated 1 variable/);
assert.doesNotMatch(ok.stdout, new RegExp(secret));
assert.doesNotMatch(ok.stderr, new RegExp(secret));
assert.match(readFileSync(envFile, "utf8"), /^BRAVE_SEARCH_API_KEY=fake-secret-for-configure-test$/m);

const wrongSource = run([
  "--source",
  "brave",
  "--project-env-file",
  resolve(tempDir, "wrong.env"),
  "--set",
  "FIRECRAWL_API_KEY=fake"
]);

assert.equal(wrongSource.status, 1);
assert.match(wrongSource.stderr, /does not belong to selected source/);

console.log("configure sources tests ok");
