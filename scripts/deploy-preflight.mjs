#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const modeArg = process.argv.find((arg) => arg.startsWith("--mode="));
const expectedMode = modeArg?.slice("--mode=".length) || "container";
const allowedModes = new Set(["container", "vps"]);

if (!allowedModes.has(expectedMode)) {
  console.error("Usage: node scripts/deploy-preflight.mjs --mode=container|vps");
  process.exit(1);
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

const env = {
  ...parseEnvFile(resolve(root, ".env")),
  ...parseEnvFile(resolve(root, ".env.local")),
  ...process.env
};

function isSet(name) {
  return Boolean(String(env[name] ?? "").trim());
}

function envList(name) {
  return String(env[name] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function fileContains(path, snippet) {
  const absolutePath = resolve(root, path);
  return existsSync(absolutePath) && readFileSync(absolutePath, "utf8").includes(snippet);
}

const blockers = [];
const warnings = [];
const lines = [`Deploy preflight mode=${expectedMode}`];

if (!existsSync(resolve(root, ".env"))) {
  blockers.push(".env is missing; copy deploy/env.production.example to .env and fill required values");
}

if (!isSet("TELEGRAM_BOT_TOKEN")) {
  blockers.push("TELEGRAM_BOT_TOKEN is missing");
}

const destinations = isSet("TELEGRAM_TARGET_CHAT_ID") ? 1 : envList("TELEGRAM_ALLOWED_USER_IDS").length;
lines.push(`Telegram destinations: ${destinations}`);
if (destinations === 0) {
  blockers.push("set TELEGRAM_TARGET_CHAT_ID or TELEGRAM_ALLOWED_USER_IDS");
}

if ((env.BOT_DRY_RUN ?? "false") !== "false") {
  blockers.push("BOT_DRY_RUN must be false for live delivery");
}

if ((env.BOT_AUTO_POST_ENABLED ?? "true") !== "true") {
  blockers.push("BOT_AUTO_POST_ENABLED must be true");
}

if ((env.BOT_AUTO_POST_COLLECT ?? "true") !== "true") {
  blockers.push("BOT_AUTO_POST_COLLECT must be true");
}

const runtimeMode = String(env.PRODUCTION_RUNTIME_MODE ?? "").trim();
lines.push(`Configured PRODUCTION_RUNTIME_MODE: ${runtimeMode || "missing"}`);
if (expectedMode === "vps" && runtimeMode !== "vps") {
  blockers.push("set PRODUCTION_RUNTIME_MODE=vps for systemd VPS deploy");
}

if (expectedMode === "container") {
  if (!fileContains("deploy/docker-compose.prod.yml", "PRODUCTION_RUNTIME_MODE: container")) {
    blockers.push("deploy/docker-compose.prod.yml must set PRODUCTION_RUNTIME_MODE: container");
  }

  if (runtimeMode && runtimeMode !== "container" && runtimeMode !== "vps") {
    warnings.push(`unexpected .env PRODUCTION_RUNTIME_MODE=${runtimeMode}; compose overrides it to container inside the service`);
  }
}

for (const path of ["Dockerfile", "deploy/docker-compose.prod.yml", "deploy/systemd/retouch-leads.service", "scripts/run-bot-stack-prod.mjs"]) {
  if (!existsSync(resolve(root, path))) {
    blockers.push(`missing deploy artifact: ${path}`);
  }
}

mkdirSync(resolve(root, "data"), { recursive: true });
lines.push("Persistent data dir: ok");

const expansionConfigured = [
  "CUSTOM_RETOUCH_FEED_URLS",
  "BRAVE_SEARCH_API_KEY",
  "FIRECRAWL_API_KEY",
  "THREADS_ACCESS_TOKEN",
  "ADZUNA_APP_ID",
  "JOOBLE_API_KEY",
  "SUPERJOB_API_APP_ID",
  "INGEST_WEBHOOK_TOKEN"
].some(isSet);

if (!expansionConfigured) {
  warnings.push("no optional expansion key/feed/webhook is configured; no-key RU sources still run, but production readiness may stay limited");
}

lines.push(`Expansion configured: ${expansionConfigured ? "yes" : "no"}`);
lines.push("");
lines.push(`Blockers: ${blockers.length}`);
for (const blocker of blockers) {
  lines.push(`  - ${blocker}`);
}
lines.push(`Warnings: ${warnings.length}`);
for (const warning of warnings) {
  lines.push(`  - ${warning}`);
}
lines.push(blockers.length === 0 ? "Deploy preflight: ok" : "Deploy preflight: not ready");

console.log(lines.join("\n"));

if (blockers.length > 0) {
  process.exit(2);
}
