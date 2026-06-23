#!/usr/bin/env node
import { spawn } from "node:child_process";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const searchSources = {
  brave: {
    label: "Brave Search",
    vars: ["BRAVE_SEARCH_API_KEY"]
  },
  firecrawl: {
    label: "Firecrawl Search",
    vars: ["FIRECRAWL_API_KEY"]
  }
};

function argValue(name) {
  const prefix = `--${name}=`;
  const direct = process.argv.find((arg) => arg.startsWith(prefix));

  if (direct) {
    return direct.slice(prefix.length).trim() || undefined;
  }

  const index = process.argv.indexOf(`--${name}`);
  const next = index >= 0 ? process.argv[index + 1] : undefined;
  return next && !next.startsWith("--") ? next.trim() || undefined : undefined;
}

function argValues(name) {
  const result = [];
  const prefix = `--${name}=`;

  for (let index = 0; index < process.argv.length; index += 1) {
    const arg = process.argv[index];

    if (arg.startsWith(prefix)) {
      const value = arg.slice(prefix.length).trim();

      if (value) {
        result.push(value);
      }
      continue;
    }

    if (arg === `--${name}`) {
      const next = process.argv[index + 1];

      if (next && !next.startsWith("--")) {
        result.push(next.trim());
        index += 1;
      }
    }
  }

  return result;
}

function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

function printUsage() {
  console.log(
    [
      "Usage:",
      "  npm run sources:connect-search",
      "  npm run sources:connect-search -- --source brave",
      "  npm run sources:connect-search -- --source firecrawl",
      "  npm run sources:connect-search -- --source all --dry-run",
      "",
      "Sources: brave, firecrawl, all",
      "Options:",
      "  --project-env-file .env.local   write/read another project env file",
      "  --set NAME=value                pass through to sources:configure",
      "  --set NAME                      read value from current process env NAME",
      "  --skip-configure                validate existing env only",
      "  --dry-run                       show setup/config state without prompting or validating APIs",
      "",
      "Secrets are handled by sources:configure and are never printed by this script."
    ].join("\n")
  );
}

function selectedSources() {
  const source = argValue("source") ?? "all";

  if (source === "help") {
    printUsage();
    process.exit(0);
  }

  if (source === "all") {
    return Object.keys(searchSources);
  }

  if (!searchSources[source]) {
    console.error("Unknown search source. Use one of: all, brave, firecrawl.");
    process.exit(1);
  }

  return [source];
}

function setArgsForSource(source) {
  const allowed = new Set(searchSources[source].vars);
  const result = [];

  for (const value of argValues("set")) {
    const name = value.includes("=") ? value.slice(0, value.indexOf("=")).trim() : value.trim();

    if (allowed.has(name)) {
      result.push("--set", value);
    }
  }

  return result;
}

function run(label, command, args, allowedExitCodes = [0]) {
  return new Promise((resolveRun, rejectRun) => {
    console.log(`\n> ${label}`);
    const child = spawn(command, args, {
      cwd: projectRoot,
      env: process.env,
      stdio: "inherit"
    });

    child.on("error", rejectRun);
    child.on("close", (code) => {
      if (allowedExitCodes.includes(code ?? 1)) {
        resolveRun(code ?? 0);
        return;
      }

      rejectRun(new Error(`${label} failed with exit code ${code ?? "unknown"}`));
    });
  });
}

async function dryRun(source) {
  await run(`setup checklist (${source})`, "npm", ["run", "sources:setup", "--", "--source", source]);
  await run(
    `configure dry-run (${source})`,
    process.execPath,
    [
      "scripts/configure-sources.mjs",
      "--source",
      source,
      "--dry-run",
      "--project-env-file",
      argValue("project-env-file") ?? ".env",
      ...setArgsForSource(source)
    ]
  );
  await run(`fat config check (${source})`, "npm", [
    "run",
    "sources:fat-check",
    "--",
    "--config-only",
    "--source",
    source
  ]);
}

async function connect(source) {
  const envFile = argValue("project-env-file") ?? ".env";

  if (!hasFlag("skip-configure")) {
    await run(
      `configure ${searchSources[source].label}`,
      process.execPath,
      [
        "scripts/configure-sources.mjs",
        "--source",
        source,
        "--project-env-file",
        envFile,
        ...setArgsForSource(source)
      ]
    );
  }

  await run(`strict config check (${source})`, "npm", [
    "run",
    "sources:fat-check",
    "--",
    "--config-only",
    "--strict-ready",
    "--source",
    source
  ]);
  await run(`search validate (${source})`, "npm", ["run", "search:validate", "--", "--source", source], [0, 3]);
  await run(`fat collect check (${source})`, "npm", ["run", "sources:fat-check", "--", "--source", source]);
}

async function main() {
  const sources = selectedSources();

  if (hasFlag("help")) {
    printUsage();
    return;
  }

  for (const source of sources) {
    if (hasFlag("dry-run")) {
      await dryRun(source);
    } else {
      await connect(source);
    }
  }

  console.log(
    "\nSearch source connection flow finished. Check /fat_sources, /fat_check, or pilot readiness for bot-side status."
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
