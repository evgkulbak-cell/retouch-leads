#!/usr/bin/env node
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const tempRoot = resolve(root, ".tmp-production-report-test");
const fixturePath = resolve(tempRoot, "commands.json");
const outputPath = resolve(tempRoot, "launch-report.md");

function run(args) {
  return spawnSync(process.execPath, ["scripts/production-report.mjs", ...args], {
    cwd: root,
    encoding: "utf8"
  });
}

function output(result) {
  return [result.stdout, result.stderr].filter(Boolean).join("\n");
}

try {
  rmSync(tempRoot, { recursive: true, force: true });
  mkdirSync(tempRoot, { recursive: true });

  const printPlan = run(["--print-plan"]);
  assert.equal(printPlan.status, 0, output(printPlan));
  assert.match(printPlan.stdout, /Production launch report plan/);
  assert.match(printPlan.stdout, /npm run pilot:check/);
  assert.match(printPlan.stdout, /npm run production:readiness -- --strict/);
  assert.match(printPlan.stdout, /npm run feedback:summary -- --production --review-limit 20/);
  assert.match(printPlan.stdout, /npm run sources:policy-audit/);
  assert.match(printPlan.stdout, /npm run sources:fat-check -- --config-only/);
  assert.match(printPlan.stdout, /npm run deploy:verify -- --print-plan --mode container/);
  assert.match(printPlan.stdout, /This command does not deploy, restart, write env files, or change runtime data/);

  writeFileSync(
    fixturePath,
    JSON.stringify(
      {
        "npm run pilot:check": { status: 0, stdout: "pilot check ok\n" },
        "npm run production:readiness -- --strict": {
          status: 2,
          stdout: [
            "Production readiness",
            "Blockers: 2",
            "  - independent runtime is not confirmed",
            "  - bot runtime is not clean",
            "Warnings: 0",
            "Production status: not ready for expensive subscription"
          ].join("\n")
        },
        "npm run feedback:summary -- --production --review-limit 20": {
          status: 0,
          stdout: "productionFeedbackGate\n  status=ready events=21/20 sources=7/3 goodRate=90%\n"
        },
        "npm run sources:policy-audit": { status: 0, stdout: "Source policy audit: ok\n" },
        "npm run sources:fat-check -- --config-only": {
          status: 0,
          stdout: "fatSourceCheckTotal ready=0 missing=9 relevant=0 errors=0\n"
        },
        "npm run deploy:verify -- --print-plan --mode container": {
          status: 0,
          stdout: "Post-deploy verification plan\nmode=container\n"
        }
      },
      null,
      2
    )
  );

  const result = run(["--fixture", fixturePath, "--output", outputPath]);
  assert.equal(result.status, 0, output(result));
  assert.equal(result.stderr, "");
  assert.ok(existsSync(outputPath), "report should be written");
  assert.match(result.stdout, /Production launch report written:/);

  const report = readFileSync(outputPath, "utf8");
  assert.match(report, /^# Retouch Leads Launch Report/m);
  assert.match(report, /## Verdict/);
  assert.match(report, /Pilot: PASS/);
  assert.match(report, /Production: BLOCKED/);
  assert.match(report, /independent runtime is not confirmed/);
  assert.match(report, /bot runtime is not clean/);
  assert.match(report, /retouch-leads-deploy-bundle\.tar\.gz/);
  assert.match(report, /retouch-leads-data-snapshot\.tar\.gz/);
  assert.match(report, /## Command Evidence/);
  assert.doesNotMatch(report, /TELEGRAM_BOT_TOKEN|API_KEY=.*[A-Za-z0-9]|\.env=/);
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}

console.log("production report tests ok");
