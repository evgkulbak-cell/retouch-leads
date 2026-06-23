#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const label = process.env.LAUNCH_AGENT_LABEL ?? "ru.retouch-leads.bot";
const plistPath = resolve(root, "data", `${label}.plist`);
const logPath = resolve(root, "logs", "launch-agent.log");
const errorLogPath = resolve(root, "logs", "launch-agent.err.log");

function commandPath(command) {
  const result = spawnSync("/usr/bin/env", ["which", command], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"]
  });
  const value = result.stdout.trim();
  return result.status === 0 && value ? value : undefined;
}

function escapeXml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function plistValue(value) {
  return `<string>${escapeXml(value)}</string>`;
}

function buildPlist() {
  const npmPath = process.env.NPM_BIN || commandPath("npm");

  if (!npmPath) {
    throw new Error("npm not found. Set NPM_BIN=/absolute/path/to/npm and run again.");
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${plistValue(label)}
  <key>WorkingDirectory</key>
  ${plistValue(root)}
  <key>ProgramArguments</key>
  <array>
    ${plistValue(npmPath)}
    ${plistValue("run")}
    ${plistValue("bot:stack")}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  ${plistValue(logPath)}
  <key>StandardErrorPath</key>
  ${plistValue(errorLogPath)}
</dict>
</plist>
`;
}

function printUsage() {
  console.error("Usage: node scripts/launch-agent.mjs <print|write|check>");
  console.error("  print  Print launchd plist to stdout");
  console.error(`  write  Write plist inside project: ${plistPath}`);
  console.error("  check  Verify project plist exists and matches the current template");
}

function checkPlist(plist) {
  if (!existsSync(plistPath)) {
    console.log("launch agent plist status: missing");
    console.log(`Run: npm run bot:launch-agent:write`);
    return false;
  }

  const current = readFileSync(plistPath, "utf8");

  if (current !== plist) {
    console.log("launch agent plist status: stale");
    console.log(`Run: npm run bot:launch-agent:write`);
    return false;
  }

  console.log("launch agent plist status: ok");
  console.log(`plist=${plistPath}`);
  console.log("This only verifies the project-local plist. It does not inspect or install macOS LaunchAgents.");
  return true;
}

function main() {
  const command = process.argv[2] ?? "print";
  const plist = buildPlist();

  if (command === "print") {
    process.stdout.write(plist);
    return;
  }

  if (command === "write") {
    mkdirSync(dirname(plistPath), { recursive: true });
    mkdirSync(dirname(logPath), { recursive: true });
    writeFileSync(plistPath, plist);
    console.log(`launch agent plist written: ${plistPath}`);
    console.log("This command did not install it into macOS LaunchAgents.");
    console.log("Install manually only after you approve the system-level step.");
    return;
  }

  if (command === "check") {
    if (!checkPlist(plist)) {
      process.exit(2);
    }
    return;
  }

  printUsage();
  process.exit(1);
}

if (!existsSync(root)) {
  throw new Error(`Project root not found: ${root}`);
}

main();
