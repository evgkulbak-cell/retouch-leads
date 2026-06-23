#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

function run(args = [], env = {}) {
  return spawnSync("npm", ["run", "sources:policy-audit", "--", ...args], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      ...env
    }
  });
}

function output(result) {
  return [result.stdout, result.stderr].filter(Boolean).join("\n");
}

const ok = run();
assert.equal(ok.status, 0, output(ok));
assert.match(ok.stdout, /Source policy audit/);
assert.match(ok.stdout, /RU layer: ok/);
assert.match(ok.stdout, /foreign high-value layer: ok/);
assert.match(ok.stdout, /premium exclusions: ok/);
assert.match(ok.stdout, /waiting expansion bridges: ok/);
assert.match(ok.stdout, /Source policy audit: ok/);
assert.doesNotMatch(ok.stdout, /TELEGRAM_BOT_TOKEN|API_KEY=.*[A-Za-z0-9]/);

const missingExclusions = run([], {
  BOT_AUTO_POST_EXCLUDE_SOURCE_IDS: "upwork-photo-jobs"
});
assert.notEqual(missingExclusions.status, 0, output(missingExclusions));
assert.match(output(missingExclusions), /premium exclusions missing/);
assert.match(output(missingExclusions), /fiverr-photo-briefs/);

const printPolicy = run(["--print-policy"]);
assert.equal(printPolicy.status, 0, output(printPolicy));
assert.match(printPolicy.stdout, /lowEndOrGeoRiskSourceIds/);
assert.match(printPolicy.stdout, /foreignHighValueSourceIds/);
assert.match(printPolicy.stdout, /upwork-photo-jobs/);
assert.match(printPolicy.stdout, /himalayas-photo-jobs/);

console.log("source policy audit tests ok");
