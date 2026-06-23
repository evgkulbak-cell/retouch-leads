#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const allowedModes = new Set(["container", "vps"]);

function parseArgs(argv) {
  const result = {
    mode: "container",
    printPlan: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--print-plan") {
      result.printPlan = true;
      continue;
    }

    if (arg === "--mode") {
      const value = argv[index + 1];
      if (!value) {
        throw new Error("--mode requires container or vps");
      }
      result.mode = value;
      index += 1;
      continue;
    }

    if (arg.startsWith("--mode=")) {
      result.mode = arg.slice("--mode=".length);
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      result.help = true;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  if (!allowedModes.has(result.mode)) {
    throw new Error("--mode must be container or vps");
  }

  return result;
}

function parseEnvFile(filePath) {
  if (!existsSync(filePath)) {
    return {};
  }

  const result = {};

  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match) {
      result[match[1]] = match[2].replace(/^['"]|['"]$/g, "").trim();
    }
  }

  return result;
}

function apiUrl() {
  const env = {
    ...parseEnvFile(resolve(root, ".env")),
    ...parseEnvFile(resolve(root, ".env.local")),
    ...process.env
  };

  return env.API_URL || `http://localhost:${env.API_PORT || "4310"}`;
}

function plannedCommands(mode, url) {
  return [
    "npm run runtime:portable-check",
    `npm run deploy:preflight:${mode}`,
    "npm run bot:status",
    `GET ${url}/health`,
    "npm run production:readiness -- --strict"
  ];
}

function printPlan(mode, url) {
  const lines = [
    "Post-deploy verification plan",
    `mode=${mode}`,
    "",
    "Run after the server/container service is already deployed and running.",
    "This command does not deploy, restart, write env files, or change runtime data.",
    "",
    ...plannedCommands(mode, url).map((command, index) => `${index + 1}. ${command}`)
  ];

  console.log(lines.join("\n"));
}

function printHelp() {
  console.log(
    [
      "Usage: node scripts/post-deploy-verify.mjs [--mode container|vps] [--print-plan]",
      "",
      "Runs the post-deploy acceptance checks for an already running production service.",
      "Default mode: container."
    ].join("\n")
  );
}

function runCommand(command, args) {
  const printable = [command, ...args].join(" ");
  console.log(`\n> ${printable}`);

  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    shell: false,
    stdio: "inherit"
  });

  if (result.status !== 0) {
    throw new Error(`post-deploy verification failed: ${printable}`);
  }
}

async function verifyHealth(url) {
  console.log(`\n> GET ${url}/health`);
  const response = await fetch(`${url}/health`);
  if (!response.ok) {
    throw new Error(`health check failed: HTTP ${response.status}`);
  }
  console.log("health check ok");
}

try {
  const args = parseArgs(process.argv.slice(2));
  const url = apiUrl();

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  if (args.printPlan) {
    printPlan(args.mode, url);
    process.exit(0);
  }

  console.log("Post-deploy verification");
  console.log(`mode=${args.mode}`);
  console.log("This command does not deploy, restart, write env files, or change runtime data.");

  runCommand("npm", ["run", "runtime:portable-check"]);
  runCommand("npm", ["run", `deploy:preflight:${args.mode}`]);
  runCommand("npm", ["run", "bot:status"]);
  await verifyHealth(url);
  runCommand("npm", ["run", "production:readiness", "--", "--strict"]);

  console.log("\nPost-deploy verification: ready");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
