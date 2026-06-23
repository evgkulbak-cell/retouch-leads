#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { platform } from "node:os";

const checks = [
  ["npm", ["run", "typecheck"]],
  ["npm", ["test"]],
  ["npm", ["run", "sources:audit"]],
  ["npm", ["run", "sources:policy-audit"]],
  ["npm", ["run", "sources:configure:test"]],
  ["npm", ["run", "pilot:preview:test"]],
  ["npm", ["run", "production:readiness:test"]],
  ["npm", ["run", "production:handoff:test"]],
  ["npm", ["run", "production:report:test"]],
  ["npm", ["run", "deploy:bundle:test"]],
  ["npm", ["run", "deploy:verify:test"]],
  ["npm", ["run", "data:snapshot:test"]],
  ["npm", ["run", "runtime:clean-verify:test"]],
  ["npm", ["run", "sources:fat-check", "--", "--config-only"]],
  ["npm", ["run", "ingest:validate", "--", "--sample", "webhook", "--strict"]],
  ["npm", ["run", "ingest:validate", "--", "--sample", "email", "--strict"]],
  ["npm", ["run", "runtime:portable-check"]],
  ["npm", ["run", "pilot:readiness", "--", "--strict"]]
];

if (platform() === "darwin") {
  checks.splice(checks.length - 1, 0, ["npm", ["run", "bot:launch-agent:check"]]);
}

for (const [command, args] of checks) {
  const printable = [command, ...args].join(" ");
  console.log(`\n> ${printable}`);

  const result = spawnSync(command, args, {
    stdio: "inherit",
    shell: false
  });

  if (result.status !== 0) {
    console.error(`\npilot check failed: ${printable}`);
    process.exit(result.status ?? 1);
  }
}

console.log("\npilot check ok");
