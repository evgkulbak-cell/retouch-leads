#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { platform } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const strict = process.argv.includes("--strict");

const fatSourceIds = new Set([
  "brave-search-retouch-jobs",
  "firecrawl-search-retouch-jobs",
  "custom-retouch-feeds",
  "upwork-photo-jobs",
  "fiverr-photo-briefs",
  "threads-keyword-search",
  "adzuna-photo-jobs",
  "jooble-photo-jobs",
  "superjob-retoucher-jobs"
]);
const portableRuntimeArtifactPaths = [
  "Dockerfile",
  "deploy/docker-compose.prod.yml",
  "deploy/systemd/retouch-leads.service",
  "scripts/run-bot-stack-prod.mjs"
];

function parseEnvFile(filePath) {
  if (!existsSync(filePath)) {
    return {};
  }

  const result = {};

  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);

    if (!match) {
      continue;
    }

    result[match[1]] = match[2].replace(/^['"]|['"]$/g, "").trim();
  }

  return result;
}

const env = {
  ...parseEnvFile(resolve(root, ".env")),
  ...parseEnvFile(resolve(root, ".env.local")),
  ...process.env
};

function envList(name) {
  return String(env[name] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function isSet(name) {
  return Boolean(String(env[name] ?? "").trim());
}

function apiUrl() {
  return env.API_URL ?? `http://localhost:${env.API_PORT ?? "4310"}`;
}

function launchAgentStatus() {
  const label = env.LAUNCH_AGENT_LABEL || "ru.retouch-leads.bot";
  const plistPath = resolve(root, "data", `${label}.plist`);

  if (!existsSync(plistPath)) {
    return {
      ok: false,
      message: `missing project plist: ${plistPath}`
    };
  }

  const plist = readFileSync(plistPath, "utf8");
  const requiredSnippets = [
    "<key>RunAtLoad</key>",
    "<true/>",
    "<key>KeepAlive</key>",
    `<string>${root}</string>`,
    "<string>bot:stack</string>"
  ];
  const missing = requiredSnippets.filter((snippet) => !plist.includes(snippet));

  if (missing.length > 0) {
    return {
      ok: false,
      message: `project plist looks stale or incomplete: missing ${missing.join(", ")}`
    };
  }

  return {
    ok: true,
    message: `project plist ok: ${plistPath}`
  };
}

function portableRuntimeArtifactStatus() {
  const missing = portableRuntimeArtifactPaths.filter((path) => !existsSync(resolve(root, path)));

  if (missing.length > 0) {
    return {
      ok: false,
      message: `missing portable runtime artifacts: ${missing.join(", ")}`
    };
  }

  return {
    ok: true,
    message: "Docker/systemd production artifacts exist"
  };
}

function latestMtimeMs(paths) {
  let latest = 0;

  for (const path of paths) {
    if (isIgnoredBotRuntimePath(path)) {
      continue;
    }

    if (!existsSync(path)) {
      continue;
    }

    const stat = statSync(path);
    latest = Math.max(latest, stat.mtimeMs);

    if (!stat.isDirectory()) {
      continue;
    }

    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) {
        continue;
      }

      latest = Math.max(latest, latestMtimeMs([resolve(path, entry.name)]));
    }
  }

  return latest;
}

function isIgnoredBotRuntimePath(path) {
  return path.endsWith(".test.ts") || path.includes("/apps/bot/src/scripts/");
}

function botRuntimeStatus() {
  const runtimePath = resolve(root, "data", "bot-runtime.json");

  if (!existsSync(runtimePath)) {
    return {
      status: "unknown",
      message: "bot runtime manifest is missing; restart/live reload has not written data/bot-runtime.json yet"
    };
  }

  try {
    const runtime = JSON.parse(readFileSync(runtimePath, "utf8"));
    const latestSourceMtimeMs = latestMtimeMs([resolve(root, "apps/bot/src")]);
    const startedAtMs = Date.parse(runtime.startedAt ?? "");
    const stale = Number.isFinite(startedAtMs) && latestSourceMtimeMs > startedAtMs + 2_000;

    return {
      status: stale ? "maybe_stale" : "ok",
      message: `pid=${runtime.pid ?? "unknown"} startedAt=${runtime.startedAt ?? "unknown"} latestSourceModifiedAt=${latestSourceMtimeMs ? new Date(latestSourceMtimeMs).toISOString() : "unknown"}`
    };
  } catch (error) {
    return {
      status: "unknown",
      message: `bot runtime manifest is unreadable: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}

function processState() {
  const pidFile = resolve(root, "data", "bot-stack.pid");

  if (!existsSync(pidFile)) {
    return {
      running: false,
      signalable: false,
      message: "pid file is missing"
    };
  }

  const pid = Number(readFileSync(pidFile, "utf8").trim());

  if (!Number.isFinite(pid) || pid <= 0) {
    return {
      running: false,
      signalable: false,
      message: "pid file is invalid"
    };
  }

  try {
    process.kill(pid, 0);
    return {
      pid,
      running: true,
      signalable: true,
      message: "process is visible and signalable"
    };
  } catch (error) {
    if (error?.code === "EPERM") {
      return {
        pid,
        running: true,
        signalable: false,
        message: "process is visible but this environment cannot restart it"
      };
    }

    return {
      pid,
      running: false,
      signalable: false,
      message: error instanceof Error ? error.message : String(error)
    };
  }
}

async function getJson(path) {
  const response = await fetch(`${apiUrl()}${path}`);

  if (!response.ok) {
    throw new Error(`API ${response.status}`);
  }

  return response.json();
}

function topCounts(counts = {}, limit = 6) {
  return Object.entries(counts)
    .sort((left, right) => Number(right[1]) - Number(left[1]))
    .slice(0, limit)
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");
}

function setIntersection(left, right) {
  return [...left].filter((item) => right.has(item));
}

async function main() {
  const blockers = [];
  const warnings = [];
  const lines = [];

  const bot = processState();
  const allowedUsers = new Set(envList("TELEGRAM_ALLOWED_USER_IDS"));
  const feedbackUsersRaw = envList("TELEGRAM_FEEDBACK_USER_IDS");
  const feedbackUsers = new Set(feedbackUsersRaw.length > 0 ? feedbackUsersRaw : [...allowedUsers].slice(0, 1));
  const feedbackDestinationsRaw = envList("TELEGRAM_FEEDBACK_DESTINATION_IDS");
  const feedbackDestinations = new Set(
    feedbackDestinationsRaw.length > 0 ? feedbackDestinationsRaw : [...feedbackUsers]
  );
  const targetChat = isSet("TELEGRAM_TARGET_CHAT_ID");
  const token = isSet("TELEGRAM_BOT_TOKEN");
  const dryRun = (env.BOT_DRY_RUN ?? "false") !== "false" || !token;
  const deliveryDestinationIds = new Set(
    targetChat ? [String(env.TELEGRAM_TARGET_CHAT_ID ?? "").trim()].filter(Boolean) : [...allowedUsers]
  );
  const deliveryDestinations = deliveryDestinationIds.size;
  const feedbackDeliveryOverlap = setIntersection(feedbackDestinations, deliveryDestinationIds);
  const feedbackOverlapsAllDelivery =
    deliveryDestinations > 0 && feedbackDeliveryOverlap.length === deliveryDestinations;
  const feedbackSeparate = feedbackDestinations.size > 0 && !feedbackOverlapsAllDelivery;
  const feedbackIsolation =
    feedbackDestinations.size === 0
      ? "not_configured"
      : deliveryDestinations <= 1 && feedbackDeliveryOverlap.length === 0
        ? "single_destination"
        : feedbackDeliveryOverlap.length === 0
          ? "separate_admin_destination"
          : feedbackOverlapsAllDelivery
            ? "overlaps_all_delivery_destinations"
            : "admin_subset_of_delivery_destinations";

  if (!bot.running) {
    blockers.push(`bot process is not running: ${bot.message}`);
  } else if (!bot.signalable) {
    warnings.push(`bot is running but current shell cannot restart it: ${bot.message}`);
  }

  if (!token) {
    blockers.push("TELEGRAM_BOT_TOKEN is not configured");
  }

  if (dryRun) {
    blockers.push("Telegram delivery is in dry-run mode");
  }

  if (deliveryDestinations === 0) {
    blockers.push("no Telegram delivery destination is configured");
  }

  if (!feedbackSeparate && deliveryDestinations > 1) {
    blockers.push("feedback controls are not clearly separated from retoucher destinations");
  }

  lines.push("Pilot readiness");
  lines.push(`API: ${apiUrl()}`);
  lines.push(`Bot: running=${bot.running} signalable=${bot.signalable}${bot.pid ? ` pid=${bot.pid}` : ""}`);

  const portableRuntime = portableRuntimeArtifactStatus();
  lines.push(`Portable runtime artifacts: ${portableRuntime.ok ? "ok" : "needs setup"}`);
  if (!portableRuntime.ok) {
    warnings.push(portableRuntime.message);
  }

  if (platform() === "darwin") {
    const launchAgent = launchAgentStatus();
    lines.push(`LaunchAgent project plist: ${launchAgent.ok ? "ok" : "needs setup"}`);
    if (!launchAgent.ok) {
      warnings.push(launchAgent.message);
    }
  } else {
    lines.push("LaunchAgent project plist: skipped (non-mac runtime; use Docker/systemd)");
  }

  const runtime = botRuntimeStatus();
  lines.push(`Bot runtime manifest: ${runtime.status}`);
  if (runtime.status !== "ok") {
    warnings.push(runtime.message);
  }
  lines.push(
    `Telegram: dryRun=${dryRun} destinations=${deliveryDestinations} allowedUsers=${allowedUsers.size} feedbackAdmins=${feedbackUsers.size} feedbackDestinations=${feedbackDestinations.size}`
  );
  lines.push(
    `Feedback controls: ${feedbackSeparate ? "admin-only" : "needs review"} isolation=${feedbackIsolation} deliveryOverlap=${feedbackDeliveryOverlap.length}/${deliveryDestinations}`
  );

  try {
    await getJson("/health");
    lines.push("API health: ok");
  } catch (error) {
    blockers.push(`API is not reachable: ${error instanceof Error ? error.message : String(error)}`);
    lines.push("API health: down");
  }

  try {
    const sources = await getJson("/sources");
    const items = Array.isArray(sources.items) ? sources.items : [];
    const active = items.filter((source) => source.enabled);
    const collectable = active.filter((source) => source.collectable);
    const errors = active.filter((source) => source.run?.status === "error");
    const waiting = active.filter((source) => source.configuration?.status === "waiting");
    const waitingFat = waiting.filter((source) => fatSourceIds.has(source.id));
    const readyFat = active.filter(
      (source) => fatSourceIds.has(source.id) && source.configuration?.status !== "waiting"
    );

    if (errors.length > 0) {
      warnings.push(`source errors: ${errors.map((source) => source.id).join(", ")}`);
    }

    if (waitingFat.length > 0) {
      warnings.push(`fat sources waiting for keys/feed URLs: ${waitingFat.map((source) => source.id).join(", ")}`);
    }

    lines.push(
      `Sources: active=${active.length} collectable=${collectable.length} waiting=${waiting.length} waitingFat=${waitingFat.length} readyFat=${readyFat.length} errors=${errors.length}`
    );

    for (const source of waitingFat) {
      const required = source.configuration?.requiredEnv?.join(", ") || "external configuration";
      lines.push(`  waiting ${source.id}: ${required}`);
    }
  } catch (error) {
    warnings.push(`cannot inspect sources: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    const params = new URLSearchParams({
      minScore: String(Number(env.BOT_AUTO_POST_MIN_SCORE ?? 35)),
      includeDemo: String(env.BOT_INCLUDE_DEMO === "true"),
      includeUnknownDates: String(env.BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES === "true"),
      maxAgeHours: String(Math.max(Number(env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1)),
      sampleLimit: "5"
    });
    const excludedSourceIds = envList("BOT_AUTO_POST_EXCLUDE_SOURCE_IDS");

    if (excludedSourceIds.length > 0) {
      params.set("excludeSourceIds", excludedSourceIds.join(","));
    }

    const diagnostics = await getJson(`/admin/autopost/diagnostics?${params.toString()}`);
    const inventory = diagnostics.inventory ?? {};
    const rejected = diagnostics.totals?.rejectedByReason ?? {};

    lines.push(
      `Autopost: candidates=${diagnostics.totals?.candidates ?? 0} fresh=${inventory.fresh ?? 0} freshQualified=${inventory.freshQualified ?? 0} sendable=${inventory.freshQualifiedSendable ?? 0}`
    );

    if ((diagnostics.totals?.candidates ?? 0) === 0) {
      lines.push(
        `Autopost silence reason: lowScore=${rejected.low_score ?? 0} excluded=${rejected.excluded_source ?? 0} tooOld=${rejected.too_old ?? 0} unknownDate=${rejected.unknown_date ?? 0} status=${rejected.status ?? 0} demo=${rejected.demo ?? 0}`
      );
    }

    const qualifiedSources = topCounts(inventory.freshQualifiedBySource);

    if (qualifiedSources) {
      lines.push(`Fresh qualified sources: ${qualifiedSources}`);
    }
  } catch (error) {
    warnings.push(`cannot inspect autopost diagnostics: ${error instanceof Error ? error.message : String(error)}`);
  }

  lines.push("");
  lines.push(`Blockers: ${blockers.length}`);
  for (const blocker of blockers) {
    lines.push(`  - ${blocker}`);
  }

  lines.push(`Warnings: ${warnings.length}`);
  for (const warning of warnings) {
    lines.push(`  - ${warning}`);
  }

  lines.push("");
  lines.push(blockers.length === 0 ? "Pilot status: runnable" : "Pilot status: not ready");

  console.log(lines.join("\n"));

  if (strict && blockers.length > 0) {
    process.exit(2);
  }
}

await main();
