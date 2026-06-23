#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const inheritedEnv = { ...process.env };
const projectRuntimeOverrideNames = new Set([
  "BOT_AUTO_POST_ENABLED",
  "BOT_AUTO_POST_COLLECT",
  "BOT_AUTO_POST_INTERVAL_SECONDS",
  "BOT_AUTO_POST_FAST_INTERVAL_SECONDS",
  "BOT_AUTO_POST_MARKET_INTERVAL_SECONDS",
  "BOT_AUTO_POST_THREADS_INTERVAL_SECONDS",
  "BOT_AUTO_POST_SEND_INTERVAL_SECONDS",
  "BOT_AUTO_POST_SOURCE_CONCURRENCY",
  "BOT_AUTO_POST_FAST_SOURCE_IDS",
  "BOT_AUTO_POST_MARKET_SOURCE_IDS",
  "BOT_AUTO_POST_DYNAMIC_MARKET_SOURCES",
  "BOT_AUTO_POST_THREADS_SOURCE_IDS",
  "BOT_AUTO_POST_EXCLUDE_SOURCE_IDS",
  "BOT_AUTO_POST_MIN_SCORE",
  "BOT_AUTO_POST_LIMIT",
  "BOT_AUTO_POST_MAX_AGE_HOURS",
  "BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES",
  "BOT_SOURCE_HEALTH_ALERTS_ENABLED",
  "BOT_SOURCE_HEALTH_INTERVAL_SECONDS",
  "BOT_POLLING_ENABLED",
  "BOT_DRY_RUN"
]);
const projectRuntimeOverrides = {};
const defaultMarketSourceIds = [
  "kwork-projects",
  "flru-projects",
  "freelance-ru-projects",
  "freelancejob-posts",
  "weblancer-photo-processing",
  "freelancer-projects",
  "guru-photo-retouch-jobs",
  "entertainmentcareers-photo-retouch",
  "truelancer-photo-editing",
  "peopleperhour-image-editing",
  "twine-photoshop-editors",
  "workana-photo-editing",
  "himalayas-photo-jobs",
  "hubstafftalent-photo-jobs",
  "dribbble-photo-jobs",
  "designcrowd-photoshop-jobs",
  "nodesk-photo-jobs",
  "workable-photo-jobs",
  "fashionunited-photo-jobs",
  "fashionworkie-retouch-jobs",
  "coroflot-retoucher-jobs",
  "jobdataapi-photo-jobs",
  "jobicy-photo-jobs",
  "arbeitnow-photo-jobs",
  "workingnomads-photo-jobs",
  "behance-photo-jobs",
  "builtin-photo-jobs",
  "powertofly-photo-jobs",
  "simplyhired-photo-jobs",
  "talentcom-photo-jobs",
  "mediabistro-photo-jobs",
  "majorplayers-photo-jobs",
  "twentyfour-seven-photo-jobs",
  "artisan-talent-photo-jobs",
  "aquent-photo-jobs",
  "roberthalf-photo-jobs",
  "careerjet-photo-retoucher-jobs",
  "reed-photo-retouch-jobs",
  "skipthedrive-photo-jobs",
  "remotive-photo-jobs",
  "virtualvocations-photo-jobs",
  "weworkremotely-photo-jobs",
  "remoteok-photoshop-jobs",
  "remoterocketship-photo-jobs",
  "free-lance-ua-retouch",
  "kadrof-photo-retouch",
  "remote-job-vacancies",
  "trudvsem-retouch-jobs",
  "hh-vacancies",
  "zarplata-retoucher-jobs",
  "rabota-ru-retoucher-jobs",
  "careerist-retoucher-jobs",
  "avito-retoucher-jobs",
  "rabota1000-retoucher-jobs",
  "gorodrabot-retoucher-jobs",
  "superjob-retoucher-jobs",
  "useme-photo-retouch-jobs",
  "onlinejobsph-photo-jobs",
  "ifyoucould-retoucher-jobs",
  "brave-search-retouch-jobs",
  "firecrawl-search-retouch-jobs",
  "upwork-photo-jobs",
  "fiverr-photo-briefs",
  "custom-retouch-feeds"
].join(",");

function readEnvOverrides(filePath, names) {
  const result = {};

  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);

    if (!match || !names.has(match[1])) {
      continue;
    }

    result[match[1]] = match[2].replace(/^['"]|['"]$/g, "").trim();
  }

  return result;
}

for (const file of [".env", ".env.local"]) {
  const path = resolve(root, file);

  if (existsSync(path)) {
    process.loadEnvFile(path);
    Object.assign(projectRuntimeOverrides, readEnvOverrides(path, projectRuntimeOverrideNames));
  }
}

const env = { ...process.env, ...projectRuntimeOverrides, ...inheritedEnv };

env.API_URL ??= `http://localhost:${env.API_PORT ?? "4310"}`;
env.BOT_AUTO_POST_ENABLED ??= "true";
env.BOT_AUTO_POST_COLLECT ??= "true";
env.BOT_AUTO_POST_INTERVAL_SECONDS ??= "300";
env.BOT_AUTO_POST_FAST_INTERVAL_SECONDS ??= "30";
env.BOT_AUTO_POST_MARKET_INTERVAL_SECONDS ??= "30";
env.BOT_AUTO_POST_THREADS_INTERVAL_SECONDS ??= "240";
env.BOT_AUTO_POST_SEND_INTERVAL_SECONDS ??= "5";
env.BOT_AUTO_POST_SOURCE_CONCURRENCY ??= "4";
env.BOT_AUTO_POST_FAST_SOURCE_IDS ??= "telegram-public-watchlist";
env.BOT_AUTO_POST_MARKET_SOURCE_IDS ??= defaultMarketSourceIds;
env.BOT_AUTO_POST_DYNAMIC_MARKET_SOURCES ??= "true";
env.BOT_AUTO_POST_THREADS_SOURCE_IDS ??= "threads-keyword-search";
env.BOT_AUTO_POST_EXCLUDE_SOURCE_IDS ??= "";
env.BOT_AUTO_POST_MIN_SCORE ??= "35";
env.BOT_AUTO_POST_MAX_AGE_HOURS ??= "72";
env.BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES ??= "false";
env.BOT_SOURCE_HEALTH_ALERTS_ENABLED ??= "true";
env.BOT_SOURCE_HEALTH_INTERVAL_SECONDS ??= "300";
env.BOT_SOURCE_HEALTH_ERROR_THRESHOLD ??= "2";
env.BOT_POLLING_ENABLED ??= "true";
env.BOT_DRY_RUN ??= "false";

const children = new Map();
let shuttingDown = false;

function log(name, line) {
  process.stdout.write(`[${name}] ${line}`);
}

function spawnProcess(name, command, args) {
  const child = spawn(command, args, {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"]
  });

  children.set(name, child);
  child.stdout.on("data", (chunk) => log(name, chunk.toString()));
  child.stderr.on("data", (chunk) => log(name, chunk.toString()));
  child.on("error", (error) => {
    children.delete(name);

    if (shuttingDown) {
      return;
    }

    console.error(`[${name}] failed to start: ${error.message}; restarting in 5s`);
    setTimeout(() => spawnProcess(name, command, args), 5_000);
  });
  child.on("exit", (code, signal) => {
    children.delete(name);

    if (shuttingDown) {
      return;
    }

    console.error(`[${name}] exited with code=${code} signal=${signal}; restarting in 5s`);
    setTimeout(() => spawnProcess(name, command, args), 5_000);
  });

  return child;
}

async function waitForApi() {
  const startedAt = Date.now();

  while (Date.now() - startedAt < 60_000) {
    try {
      const response = await fetch(`${env.API_URL}/health`);

      if (response.ok) {
        return;
      }
    } catch {
      // API is still booting.
    }

    await new Promise((resolveDelay) => setTimeout(resolveDelay, 1_000));
  }

  throw new Error(`API did not become healthy at ${env.API_URL}`);
}

function shutdown() {
  shuttingDown = true;

  for (const child of children.values()) {
    child.kill("SIGINT");
  }

  setTimeout(() => process.exit(0), 2_000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

console.log(
  [
    "Starting retouch leads bot stack",
    `API_URL=${env.API_URL}`,
    `BOT_AUTO_POST_ENABLED=${env.BOT_AUTO_POST_ENABLED}`,
    `BOT_AUTO_POST_INTERVAL_SECONDS=${env.BOT_AUTO_POST_INTERVAL_SECONDS}`,
    `BOT_AUTO_POST_FAST_INTERVAL_SECONDS=${env.BOT_AUTO_POST_FAST_INTERVAL_SECONDS}`,
    `BOT_AUTO_POST_MARKET_INTERVAL_SECONDS=${env.BOT_AUTO_POST_MARKET_INTERVAL_SECONDS}`,
    `BOT_AUTO_POST_THREADS_INTERVAL_SECONDS=${env.BOT_AUTO_POST_THREADS_INTERVAL_SECONDS}`,
    `BOT_AUTO_POST_SEND_INTERVAL_SECONDS=${env.BOT_AUTO_POST_SEND_INTERVAL_SECONDS}`,
    `BOT_AUTO_POST_SOURCE_CONCURRENCY=${env.BOT_AUTO_POST_SOURCE_CONCURRENCY}`,
    `BOT_AUTO_POST_FAST_SOURCE_IDS=${env.BOT_AUTO_POST_FAST_SOURCE_IDS}`,
    `BOT_AUTO_POST_MARKET_SOURCE_IDS=${env.BOT_AUTO_POST_MARKET_SOURCE_IDS}`,
    `BOT_AUTO_POST_DYNAMIC_MARKET_SOURCES=${env.BOT_AUTO_POST_DYNAMIC_MARKET_SOURCES}`,
    `BOT_AUTO_POST_THREADS_SOURCE_IDS=${env.BOT_AUTO_POST_THREADS_SOURCE_IDS}`,
    `BOT_AUTO_POST_EXCLUDE_SOURCE_IDS=${env.BOT_AUTO_POST_EXCLUDE_SOURCE_IDS}`,
    `BOT_AUTO_POST_MIN_SCORE=${env.BOT_AUTO_POST_MIN_SCORE}`,
    `BOT_AUTO_POST_MAX_AGE_HOURS=${env.BOT_AUTO_POST_MAX_AGE_HOURS}`,
    `BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES=${env.BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES}`,
    `BOT_SOURCE_HEALTH_ALERTS_ENABLED=${env.BOT_SOURCE_HEALTH_ALERTS_ENABLED}`,
    `BOT_SOURCE_HEALTH_INTERVAL_SECONDS=${env.BOT_SOURCE_HEALTH_INTERVAL_SECONDS}`,
    `BOT_POLLING_ENABLED=${env.BOT_POLLING_ENABLED}`,
    `BOT_DRY_RUN=${env.BOT_DRY_RUN}`,
    `TELEGRAM_BOT_TOKEN=${env.TELEGRAM_BOT_TOKEN ? "<set>" : "<not set>"}`,
    `TELEGRAM_TARGET_CHAT_ID=${env.TELEGRAM_TARGET_CHAT_ID ? "<set>" : "<not set>"}`,
    `TELEGRAM_ALLOWED_USER_IDS=${env.TELEGRAM_ALLOWED_USER_IDS ? "<set>" : "<not set>"}`
  ].join("\n")
);

const npmCommand = env.npm_execpath ? process.execPath : "npm";
const npmRun = (script) => (env.npm_execpath ? [env.npm_execpath, "run", script] : ["run", script]);

spawnProcess("api", npmCommand, npmRun("dev:api"));
await waitForApi();
spawnProcess("bot", npmCommand, npmRun("dev:bot"));
