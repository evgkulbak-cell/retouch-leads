#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

const result = spawnSync(process.execPath, ["scripts/production-handoff.mjs"], {
  cwd: root,
  encoding: "utf8"
});

assert.equal(result.status, 0, result.stderr || result.stdout);
assert.equal(result.stderr, "");

const output = result.stdout;

assert.match(output, /Production handoff/);
assert.match(output, /read-only/i);
assert.match(output, /does not deploy/i);
assert.match(output, /npm run bot:restart/);
assert.match(output, /npm run bot:status/);
assert.match(output, /npm run pilot:check/);
assert.match(output, /npm run production:readiness -- --strict/);
assert.match(output, /npm run production:report/);
assert.match(output, /artifacts\/retouch-leads-launch-report\.md/);
assert.match(output, /npm run feedback:review-pack -- --limit 20/);
assert.match(output, /npm run feedback:record -- --lead-id <lead_id> --action <good\|not_retouch\|shooting\|design\|old\|spam>/);
assert.match(output, /npm run feedback:record -- --lead-id <lead_id_1>,<lead_id_2> --action good/);
assert.match(output, /npm run feedback:summary -- --production --review-limit 20/);
assert.match(output, /npm run sources:fat-check -- --config-only/);
assert.match(output, /npm run sources:policy-audit/);
assert.match(output, /npm run deploy:bundle/);
assert.match(output, /artifacts\/retouch-leads-deploy-bundle\.tar\.gz/);
assert.match(output, /npm run data:snapshot/);
assert.match(output, /artifacts\/retouch-leads-data-snapshot\.tar\.gz/);
assert.match(output, /npm run deploy:verify -- --mode container/);
assert.match(output, /PRODUCTION_RUNTIME_MODE=vps\|container\|mac-launchagent-installed/);

console.log("production handoff tests ok");
