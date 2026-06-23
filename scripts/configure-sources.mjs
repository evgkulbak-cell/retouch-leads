#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const sourcePresets = {
  brave: {
    label: "Brave Search",
    vars: [{ name: "BRAVE_SEARCH_API_KEY", secret: true }]
  },
  firecrawl: {
    label: "Firecrawl Search",
    vars: [{ name: "FIRECRAWL_API_KEY", secret: true }]
  },
  upwork: {
    label: "Upwork feed bridge",
    vars: [{ name: "UPWORK_FEED_URLS", secret: false }]
  },
  fiverr: {
    label: "Fiverr Briefs feed bridge",
    vars: [{ name: "FIVERR_BRIEFS_FEED_URLS", secret: false }]
  },
  custom: {
    label: "Custom retouch feeds",
    vars: [{ name: "CUSTOM_RETOUCH_FEED_URLS", secret: false }],
    hint: "Accepts HTTPS, file:// inside the project, or project-relative paths like data/custom-retouch-feed.json."
  },
  adzuna: {
    label: "Adzuna Jobs API",
    vars: [
      { name: "ADZUNA_APP_ID", secret: false },
      { name: "ADZUNA_APP_KEY", secret: true }
    ]
  },
  jooble: {
    label: "Jooble REST API",
    vars: [{ name: "JOOBLE_API_KEY", secret: true }]
  },
  superjob: {
    label: "SuperJob API",
    vars: [{ name: "SUPERJOB_API_APP_ID", secret: true }]
  },
  threads: {
    label: "Threads keyword search",
    vars: [{ name: "THREADS_ACCESS_TOKEN", secret: true }]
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

function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

function printUsage() {
  console.log(
    [
      "Usage:",
      "  npm run sources:configure -- --source brave",
      "  npm run sources:configure -- --source firecrawl",
      "  npm run sources:configure -- --source upwork",
      "  npm run sources:configure -- --source all",
      "",
      "Sources: brave, firecrawl, upwork, fiverr, custom, adzuna, jooble, superjob, threads, all",
      "Options:",
      "  --project-env-file .env.local   write another project env file",
      "  --dry-run                       show what would be requested without writing",
      "  --set NAME=value                set a source variable without interactive prompt",
      "  --set NAME                      read value from current process env NAME without printing it",
      "",
      "Values are read interactively unless --set is provided. Values are never printed back."
    ].join("\n")
  );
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

function readEnvFile(filePath) {
  return existsSync(filePath) ? readFileSync(filePath, "utf8") : "";
}

function parseEnv(text) {
  const result = new Map();

  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);

    if (match) {
      result.set(match[1], match[2].replace(/^['"]|['"]$/g, "").trim());
    }
  }

  return result;
}

function escapeEnvValue(value) {
  if (/[\s#"'\\]/.test(value)) {
    return JSON.stringify(value);
  }

  return value;
}

function updateEnvText(text, updates) {
  const seen = new Set();
  const lines = text.split(/\r?\n/).map((line) => {
    const match = line.match(/^(\s*)([A-Z0-9_]+)(\s*=\s*)(.*)$/);

    if (!match || !updates.has(match[2])) {
      return line;
    }

    seen.add(match[2]);
    return `${match[1]}${match[2]}${match[3]}${escapeEnvValue(updates.get(match[2]))}`;
  });
  const missing = [...updates.keys()].filter((name) => !seen.has(name));

  if (missing.length > 0 && lines.length > 0 && lines[lines.length - 1].trim() !== "") {
    lines.push("");
  }

  for (const name of missing) {
    lines.push(`${name}=${escapeEnvValue(updates.get(name))}`);
  }

  return lines.join("\n").replace(/\n*$/, "\n");
}

function promptValue(label, secret) {
  return new Promise((resolvePrompt) => {
    const stdin = process.stdin;
    const stdout = process.stdout;

    if (!stdin.isTTY || !stdout.isTTY || !secret || !stdin.setRawMode) {
      stdout.write(`${label}: `);
      stdin.resume();
      stdin.setEncoding("utf8");
      let value = "";
      const onData = (chunk) => {
        const newlineIndex = chunk.search(/\r|\n/);

        if (newlineIndex === -1) {
          value += chunk;
          return;
        }

        value += chunk.slice(0, newlineIndex);
        stdin.off("data", onData);
        stdin.pause();
        resolvePrompt(value.trim());
      };

      stdin.on("data", onData);
      return;
    }

    stdout.write(`${label}: `);
    stdin.resume();
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    let value = "";

    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === "\u0003") {
          stdout.write("\n");
          process.exit(130);
        }

        if (char === "\r" || char === "\n") {
          stdout.write("\n");
          stdin.setRawMode(false);
          stdin.off("data", onData);
          stdin.pause();
          resolvePrompt(value.trim());
          return;
        }

        if (char === "\b" || char === "\u007f") {
          value = value.slice(0, -1);
          continue;
        }

        value += char;
      }
    };

    stdin.on("data", onData);
  });
}

function sourceKeys(sourceArg) {
  if (!sourceArg || sourceArg === "help") {
    printUsage();
    process.exit(sourceArg ? 0 : 1);
  }

  if (sourceArg === "all") {
    return Object.keys(sourcePresets);
  }

  if (!sourcePresets[sourceArg]) {
    console.error(`Unknown source: ${sourceArg}`);
    printUsage();
    process.exit(1);
  }

  return [sourceArg];
}

function parseSetArgs(values) {
  const result = new Map();

  for (const item of values) {
    const separatorIndex = item.indexOf("=");
    const name = (separatorIndex >= 0 ? item.slice(0, separatorIndex) : item).trim();
    const value = separatorIndex >= 0 ? item.slice(separatorIndex + 1).trim() : (process.env[name] ?? "").trim();

    if (!/^[A-Z0-9_]+$/.test(name)) {
      console.error(`Invalid variable name in --set: ${name || "(empty)"}`);
      process.exit(1);
    }

    if (!value) {
      console.error(`No value provided for --set ${name}. Use --set ${name}=value or export ${name} first.`);
      process.exit(1);
    }

    result.set(name, value);
  }

  return result;
}

const sourceArg = argValue("source");
const envFile = argValue("project-env-file") ?? argValue("env-file") ?? ".env";
const envPath = resolve(projectRoot, envFile);
const dryRun = hasFlag("dry-run");
const existingText = readEnvFile(envPath);
const existingEnv = parseEnv(existingText);
const updates = new Map();
const selectedSourceKeys = sourceKeys(sourceArg);
const allowedVariableNames = new Set(selectedSourceKeys.flatMap((key) => sourcePresets[key].vars.map((variable) => variable.name)));
const setUpdates = parseSetArgs(argValues("set"));

for (const name of setUpdates.keys()) {
  if (!allowedVariableNames.has(name)) {
    console.error(`Variable ${name} does not belong to selected source "${sourceArg}".`);
    console.error(`Allowed variables: ${[...allowedVariableNames].join(", ")}`);
    process.exit(1);
  }
}

for (const key of selectedSourceKeys) {
  const preset = sourcePresets[key];
  console.log(`${preset.label}`);
  if (preset.hint) {
    console.log(`  ${preset.hint}`);
  }

  for (const variable of preset.vars) {
    const existing = existingEnv.get(variable.name);
    const setValue = setUpdates.get(variable.name);
    const state = existing ? "set" : "missing";
    console.log(`  ${variable.name}: ${state}`);

    if (dryRun) {
      continue;
    }

    if (setValue) {
      updates.set(variable.name, setValue);
      continue;
    }

    if (existing) {
      continue;
    }

    const value = await promptValue(`  Enter ${variable.name}${variable.secret ? " (hidden)" : ""}`, variable.secret);

    if (value) {
      updates.set(variable.name, value);
    }
  }
}

if (dryRun) {
  console.log(`Dry run only. No changes written to ${envFile}.`);
  process.exit(0);
}

if (updates.size === 0) {
  console.log(`No new values written to ${envFile}.`);
  process.exit(0);
}

writeFileSync(envPath, updateEnvText(existingText, updates));
console.log(`Updated ${updates.size} variable(s) in ${envFile}. Values were not printed.`);
console.log("Next: run `npm run sources:setup -- --source <name>`, the matching validate command, then `npm run sources:fat-check -- --source <name>`.");
console.log("Fat source keys/feed URLs are reread from project env without a bot restart; restart only after changing bot runtime variables.");
