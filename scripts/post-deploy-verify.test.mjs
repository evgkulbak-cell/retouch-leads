#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

function run(args) {
  return spawnSync(process.execPath, ["scripts/post-deploy-verify.mjs", ...args], {
    cwd: root,
    encoding: "utf8"
  });
}

function output(result) {
  return [result.stdout, result.stderr].filter(Boolean).join("\n");
}

const containerPlan = run(["--print-plan", "--mode=container"]);
assert.equal(containerPlan.status, 0, output(containerPlan));
assert.equal(containerPlan.stderr, "");
assert.match(containerPlan.stdout, /Post-deploy verification plan/);
assert.match(containerPlan.stdout, /mode=container/);
assert.match(containerPlan.stdout, /npm run runtime:portable-check/);
assert.match(containerPlan.stdout, /npm run deploy:preflight:container/);
assert.match(containerPlan.stdout, /npm run bot:status/);
assert.match(containerPlan.stdout, /GET http:\/\/localhost:4310\/health/);
assert.match(containerPlan.stdout, /npm run production:readiness -- --strict/);
assert.match(containerPlan.stdout, /This command does not deploy, restart, write env files, or change runtime data/);
assert.doesNotMatch(containerPlan.stdout, /\.env=/);

const vpsPlan = run(["--print-plan", "--mode", "vps"]);
assert.equal(vpsPlan.status, 0, output(vpsPlan));
assert.match(vpsPlan.stdout, /mode=vps/);
assert.match(vpsPlan.stdout, /npm run deploy:preflight:vps/);
assert.doesNotMatch(vpsPlan.stdout, /npm run deploy:preflight:container/);

const invalidMode = run(["--print-plan", "--mode=local"]);
assert.notEqual(invalidMode.status, 0, output(invalidMode));
assert.match(output(invalidMode), /--mode must be container or vps/);

console.log("post-deploy verify tests ok");
