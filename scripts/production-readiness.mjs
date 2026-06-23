#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const strict = process.argv.includes("--strict");

const premiumExcludedDefaults = [
  "upwork-photo-jobs",
  "fiverr-photo-briefs",
  "freelancer-projects",
  "guru-photo-retouch-jobs",
  "truelancer-photo-editing",
  "peopleperhour-image-editing",
  "workana-photo-editing",
  "designcrowd-photoshop-jobs",
  "onlinejobsph-photo-jobs"
];
const expansionSourceIds = new Set([
  "brave-search-retouch-jobs",
  "firecrawl-search-retouch-jobs",
  "custom-retouch-feeds",
  "careerist-retoucher-jobs",
  "avito-retoucher-jobs",
  "rabota1000-retoucher-jobs",
  "fiverr-photo-briefs",
  "threads-keyword-search",
  "adzuna-photo-jobs",
  "jooble-photo-jobs",
  "superjob-retoucher-jobs"
]);
const eventExpansionSourceIds = new Set(["external-webhook-ingest", "email-alert-ingest"]);
const requiredRuSourceIds = new Set([
  "hh-vacancies",
  "zarplata-retoucher-jobs",
  "rabota-ru-retoucher-jobs",
  "careerist-retoucher-jobs",
  "avito-retoucher-jobs",
  "rabota1000-retoucher-jobs",
  "gorodrabot-retoucher-jobs",
  "trudvsem-retouch-jobs",
  "remote-job-vacancies",
  "kadrof-photo-retouch"
]);
const productionRuntimeModes = new Set(["vps", "container", "mac-launchagent-installed"]);
const deploymentArtifactPaths = [
  "Dockerfile",
  "deploy/docker-compose.prod.yml",
  "scripts/run-bot-stack-prod.mjs",
  "deploy/systemd/retouch-leads.service",
  "deploy/env.production.example",
  "docs/PRODUCTION_DEPLOY.md"
];
const positiveFeedbackActions = new Set(["good"]);
const negativeFeedbackActions = new Set(["not_retouch", "shooting", "design", "old", "spam"]);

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

async function getJson(path) {
  const response = await fetch(`${apiUrl()}${path}`);

  if (!response.ok) {
    throw new Error(`API ${response.status}`);
  }

  return response.json();
}

function latestMtimeMs(paths) {
  let latest = 0;

  for (const path of paths) {
    if (!existsSync(path) || path.endsWith(".test.ts") || path.includes("/apps/bot/src/scripts/")) {
      continue;
    }

    const stat = statSync(path);
    latest = Math.max(latest, stat.mtimeMs);

    if (!stat.isDirectory()) {
      continue;
    }

    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (!entry.name.startsWith(".")) {
        latest = Math.max(latest, latestMtimeMs([resolve(path, entry.name)]));
      }
    }
  }

  return latest;
}

function runtimeSourcePaths() {
  const configured = envList("BOT_RUNTIME_SOURCE_PATHS");

  if (configured.length > 0) {
    return configured.map((path) => resolve(root, path));
  }

  return [
    resolve(root, "apps/bot/src"),
    resolve(root, "apps/api/src"),
    resolve(root, "scripts/run-bot-stack.mjs"),
    resolve(root, "scripts/run-bot-stack-prod.mjs")
  ];
}

function botRuntimeStatus(expectedRuntimeMode) {
  const runtimePath = resolve(root, env.BOT_RUNTIME_FILE ?? "data/bot-runtime.json");

  if (!existsSync(runtimePath)) {
    return { ok: false, message: "data/bot-runtime.json missing" };
  }

  try {
    const runtime = JSON.parse(readFileSync(runtimePath, "utf8"));
    const startedAtMs = Date.parse(runtime.startedAt ?? "");
    const latestSourceMtimeMs = latestMtimeMs(runtimeSourcePaths());
    const stale = Number.isFinite(startedAtMs) && latestSourceMtimeMs > startedAtMs + 2_000;
    const runtimeMode = String(runtime.productionRuntimeMode ?? "").trim();
    const runtimeModeMismatch = Boolean(expectedRuntimeMode) && runtimeMode !== expectedRuntimeMode;
    const missingRuntimeMode = Boolean(expectedRuntimeMode) && !runtimeMode;
    const containerMismatch = expectedRuntimeMode === "container" && runtime.containerDetected !== true;

    return {
      ok:
        !stale &&
        runtime.dryRun === false &&
        runtime.autoPostEnabled === true &&
        !runtimeModeMismatch &&
        !missingRuntimeMode &&
        !containerMismatch,
      stale,
      runtimeModeMismatch,
      missingRuntimeMode,
      containerMismatch,
      runtime,
      message: `pid=${runtime.pid ?? "unknown"} startedAt=${runtime.startedAt ?? "unknown"} mode=${runtimeMode || "unknown"} container=${runtime.containerDetected === true ? "yes" : "no"} dryRun=${runtime.dryRun} autoPost=${runtime.autoPostEnabled}`
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

function readJsonLines(file) {
  if (!existsSync(file)) {
    return [];
  }

  return readFileSync(file, "utf8")
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
}

function dedupeFeedbackByLead(events) {
  const byLeadId = new Map();

  for (const event of events) {
    if (event?.leadId) {
      byLeadId.set(event.leadId, event);
    }
  }

  return [...byLeadId.values()];
}

function feedbackMetrics() {
  const file = resolve(root, env.LEAD_FEEDBACK_FILE ?? "data/lead-feedback.jsonl");
  const leadStoreFile = resolve(root, env.LEAD_STORE_FILE ?? "data/leads.json");
  const events = dedupeFeedbackByLead(readJsonLines(file).filter((event) => event?.leadId && event?.action));
  const byAction = new Map();
  const bySource = new Map();
  let positive = 0;
  let negative = 0;
  let unknownLeadIds = 0;
  let leadMap = new Map();

  if (existsSync(leadStoreFile)) {
    try {
      const payload = JSON.parse(readFileSync(leadStoreFile, "utf8"));
      leadMap = new Map((payload.leads ?? []).map((lead) => [lead.id, lead]));
    } catch {
      leadMap = new Map();
    }
  }

  for (const event of events) {
    const action = String(event.action);
    const lead = leadMap.get(event.leadId);
    const sourceId = lead?.sourceId ?? "unknown-source";

    byAction.set(action, (byAction.get(action) ?? 0) + 1);
    bySource.set(sourceId, (bySource.get(sourceId) ?? 0) + 1);

    if (!lead) {
      unknownLeadIds += 1;
    }

    if (positiveFeedbackActions.has(action)) {
      positive += 1;
    }

    if (negativeFeedbackActions.has(action)) {
      negative += 1;
    }
  }

  return {
    total: events.length,
    positive,
    negative,
    judged: positive + negative,
    sourceCount: [...bySource.keys()].filter((sourceId) => sourceId !== "unknown-source").length,
    goodRate: positive + negative > 0 ? positive / (positive + negative) : undefined,
    unknownLeadIds,
    byAction,
    bySource
  };
}

function topCounts(counts = {}, limit = 8) {
  return Object.entries(counts)
    .sort((left, right) => Number(right[1]) - Number(left[1]))
    .slice(0, limit)
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");
}

async function main() {
  const blockers = [];
  const warnings = [];
  const nextActions = [];
  const lines = [];
  const runtimeMode = String(env.PRODUCTION_RUNTIME_MODE ?? "").trim();
  const minFreshQualified = Math.max(Number(env.PRODUCTION_MIN_FRESH_QUALIFIED ?? 20), 1);
  const minFreshQualifiedSources = Math.max(Number(env.PRODUCTION_MIN_FRESH_QUALIFIED_SOURCES ?? 4), 1);
  const minFeedbackEvents = Math.max(Number(env.PRODUCTION_MIN_FEEDBACK_EVENTS ?? 20), 0);
  const minFeedbackSources = Math.max(Number(env.PRODUCTION_MIN_FEEDBACK_SOURCES ?? 3), 1);
  const minFeedbackGoodRate = Math.max(Math.min(Number(env.PRODUCTION_MIN_FEEDBACK_GOOD_RATE ?? 0.5), 1), 0);
  const eventIngestConfirmed = String(env.PRODUCTION_EVENT_INGEST_READY ?? "").trim() === "true";

  lines.push("Production readiness");
  lines.push(`API: ${apiUrl()}`);

  const missingDeploymentArtifacts = deploymentArtifactPaths.filter((path) => !existsSync(resolve(root, path)));
  lines.push(`Deployment artifacts: ${missingDeploymentArtifacts.length === 0 ? "ok" : "missing"}`);
  if (missingDeploymentArtifacts.length > 0) {
    blockers.push(`deployment artifacts missing: ${missingDeploymentArtifacts.join(", ")}`);
  }

  if (!productionRuntimeModes.has(runtimeMode)) {
    blockers.push(
      "independent runtime is not confirmed: set PRODUCTION_RUNTIME_MODE to vps, container, or mac-launchagent-installed after the service is actually deployed that way"
    );
    nextActions.push("Deploy the bot stack to VPS/container, or install the project LaunchAgent on a server Mac, then set PRODUCTION_RUNTIME_MODE accordingly and restart the stack.");
  }

  const botRuntime = botRuntimeStatus(runtimeMode);
  lines.push(`Bot runtime: ${botRuntime.ok ? "ok" : "needs review"} ${botRuntime.message}`);
  if (!botRuntime.ok) {
    blockers.push(`bot runtime is not clean: ${botRuntime.message}`);
    nextActions.push("Restart the production bot stack so the running process matches the current code and runtime env.");
  }
  if (botRuntime.missingRuntimeMode) {
    blockers.push("bot runtime manifest does not contain PRODUCTION_RUNTIME_MODE; restart the production bot stack with the current code");
    nextActions.push("Restart the production bot stack so data/bot-runtime.json is written by the deployed process.");
  }
  if (botRuntime.runtimeModeMismatch) {
    blockers.push(`bot runtime mode mismatch: env=${runtimeMode}, manifest=${botRuntime.runtime?.productionRuntimeMode ?? "missing"}`);
    nextActions.push("Align PRODUCTION_RUNTIME_MODE in project env with the actually running bot process and restart the stack.");
  }
  if (botRuntime.containerMismatch) {
    blockers.push("PRODUCTION_RUNTIME_MODE=container but running bot manifest does not confirm container runtime");
    nextActions.push("Run through deploy/docker-compose.prod.yml or set the container runtime marker only inside the real container.");
  }

  if (!isSet("TELEGRAM_BOT_TOKEN")) {
    blockers.push("TELEGRAM_BOT_TOKEN is missing");
    nextActions.push("Set TELEGRAM_BOT_TOKEN in the project env and restart the bot stack.");
  }

  if ((env.BOT_DRY_RUN ?? "false") !== "false") {
    blockers.push("BOT_DRY_RUN must be false for production");
    nextActions.push("Set BOT_DRY_RUN=false before selling access.");
  }

  const destinations = isSet("TELEGRAM_TARGET_CHAT_ID") ? 1 : envList("TELEGRAM_ALLOWED_USER_IDS").length;
  lines.push(`Telegram destinations: ${destinations}`);
  if (destinations === 0) {
    blockers.push("no Telegram delivery destination is configured");
    nextActions.push("Set TELEGRAM_TARGET_CHAT_ID or TELEGRAM_ALLOWED_USER_IDS for real delivery.");
  }

  const excluded = new Set(envList("BOT_AUTO_POST_EXCLUDE_SOURCE_IDS"));
  const missingPremiumExclusions = premiumExcludedDefaults.filter((sourceId) => !excluded.has(sourceId));
  lines.push(`Premium excluded sources: ${excluded.size}`);
  if (missingPremiumExclusions.length > 0) {
    blockers.push(`premium exclusion list misses low-end/RF-problem sources: ${missingPremiumExclusions.join(", ")}`);
    nextActions.push("Restore BOT_AUTO_POST_EXCLUDE_SOURCE_IDS so low-end/RF-problem marketplaces are excluded from premium delivery.");
  }

  try {
    await getJson("/health");
    lines.push("API health: ok");
  } catch (error) {
    blockers.push(`API health failed: ${error instanceof Error ? error.message : String(error)}`);
    nextActions.push("Start or restart the API/bot stack, then rerun npm run production:readiness.");
  }

  let readyExpansionSources = [];

  try {
    const payload = await getJson("/sources");
    const sources = Array.isArray(payload.items) ? payload.items : [];
    const byId = new Map(sources.map((source) => [source.id, source]));
    const active = sources.filter((source) => source.enabled);
    const errors = active.filter((source) => source.run?.status === "error");
    const blockingErrors = errors.filter(
      (source) =>
        requiredRuSourceIds.has(source.id) ||
        (expansionSourceIds.has(source.id) && !excluded.has(source.id)) ||
        eventExpansionSourceIds.has(source.id)
    );
    const optionalErrors = errors.filter((source) => !blockingErrors.includes(source));
    const missingRuSources = [...requiredRuSourceIds].filter((sourceId) => !byId.get(sourceId)?.enabled);
    const readyCollectableExpansionSources = active.filter(
      (source) =>
        expansionSourceIds.has(source.id) &&
        !excluded.has(source.id) &&
        source.collectable &&
        source.configuration?.status !== "waiting" &&
        source.run?.status !== "error"
    );
    const readyEventExpansionSources =
      eventIngestConfirmed && isSet("INGEST_WEBHOOK_TOKEN")
        ? active.filter((source) => eventExpansionSourceIds.has(source.id) && source.configuration?.status === "event")
        : [];

    readyExpansionSources = [...readyCollectableExpansionSources, ...readyEventExpansionSources];

    lines.push(
      `Sources: active=${active.length} errors=${errors.length} requiredRuMissing=${missingRuSources.length} readyExpansion=${readyExpansionSources.length} eventExpansion=${readyEventExpansionSources.length}`
    );

    if (blockingErrors.length > 0) {
      blockers.push(`required/expansion source errors: ${blockingErrors.map((source) => source.id).join(", ")}`);
    }

    if (optionalErrors.length > 0) {
      warnings.push(`optional source errors: ${optionalErrors.map((source) => source.id).join(", ")}`);
    }

    if (missingRuSources.length > 0) {
      blockers.push(`required RU source layer is incomplete: ${missingRuSources.join(", ")}`);
    }

    if (readyExpansionSources.length === 0) {
      blockers.push(
        "no premium expansion source is ready: configure at least one non-excluded source like Careerist/Avito/Rabota1000, Brave, Firecrawl, custom feeds, Threads, Adzuna, Jooble, SuperJob, or confirmed webhook/email ingest"
      );
      nextActions.push("Run npm run sources:setup and connect at least one non-excluded expansion source; cheapest first step is usually custom-retouch-feeds or Brave.");
    }

    if (eventIngestConfirmed && !isSet("INGEST_WEBHOOK_TOKEN")) {
      blockers.push("PRODUCTION_EVENT_INGEST_READY is true but INGEST_WEBHOOK_TOKEN is missing");
      nextActions.push("Set INGEST_WEBHOOK_TOKEN or turn PRODUCTION_EVENT_INGEST_READY back to false until the bridge is actually live.");
    }
  } catch (error) {
    blockers.push(`cannot inspect sources: ${error instanceof Error ? error.message : String(error)}`);
    nextActions.push("Check that API is running and /sources responds before treating production readiness as valid.");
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

    if (excludedSourceIds.length) {
      params.set("excludeSourceIds", excludedSourceIds.join(","));
    }

    const diagnostics = await getJson(`/admin/autopost/diagnostics?${params.toString()}`);
    const inventory = diagnostics.inventory ?? {};
    const freshQualified = Number(inventory.freshQualified ?? 0);
    const sourceCounts = inventory.freshQualifiedBySource ?? {};
    const freshQualifiedSources = Object.keys(sourceCounts).filter((sourceId) => Number(sourceCounts[sourceId]) > 0);

    lines.push(
      `Autopost inventory: freshQualified=${freshQualified} freshQualifiedSources=${freshQualifiedSources.length} sendable=${inventory.freshQualifiedSendable ?? 0}`
    );
    const top = topCounts(sourceCounts);
    if (top) {
      lines.push(`Fresh qualified source mix: ${top}`);
    }

    if (freshQualified < minFreshQualified) {
      blockers.push(`fresh qualified leads below production floor: ${freshQualified}/${minFreshQualified}`);
      nextActions.push("Increase qualified supply before selling: connect Brave/custom feeds or tune source coverage, then rerun production readiness.");
    }

    if (freshQualifiedSources.length < minFreshQualifiedSources) {
      blockers.push(`fresh qualified source diversity below floor: ${freshQualifiedSources.length}/${minFreshQualifiedSources}`);
      nextActions.push("Add or repair sources until fresh qualified leads come from enough independent platforms.");
    }
  } catch (error) {
    blockers.push(`cannot inspect autopost diagnostics: ${error instanceof Error ? error.message : String(error)}`);
    nextActions.push("Fix /admin/autopost/diagnostics before trusting delivery readiness.");
  }

  const feedback = feedbackMetrics();
  lines.push(
    `Feedback evidence: events=${feedback.total}/${minFeedbackEvents} sources=${feedback.sourceCount}/${minFeedbackSources} positive=${feedback.positive} negative=${feedback.negative} goodRate=${feedback.goodRate === undefined ? "n/a" : `${Math.round(feedback.goodRate * 100)}%`}`
  );
  const actionMix = topCounts(Object.fromEntries(feedback.byAction));
  if (actionMix) {
    lines.push(`Feedback action mix: ${actionMix}`);
  }

  if (feedback.total < minFeedbackEvents) {
    blockers.push(`not enough feedback evidence for expensive renewal claim: ${feedback.total}/${minFeedbackEvents}`);
    nextActions.push("Run /feedback_queue 20 in Telegram, or npm run feedback:summary -- --production --review-limit 20, and mark delivered leads until feedback evidence reaches the floor.");
  }

  if (feedback.total >= minFeedbackEvents && feedback.sourceCount < minFeedbackSources) {
    blockers.push(`feedback source coverage below production floor: ${feedback.sourceCount}/${minFeedbackSources}`);
    nextActions.push("Prioritize /feedback_queue items from sources without feedback so evidence covers enough platforms.");
  }

  if (feedback.goodRate !== undefined && feedback.goodRate < minFeedbackGoodRate) {
    blockers.push(`feedback good rate below production floor: ${Math.round(feedback.goodRate * 100)}%/${Math.round(minFeedbackGoodRate * 100)}%`);
    nextActions.push("Use feedback negatives to disable noisy sources before selling an expensive subscription.");
  }

  if (feedback.unknownLeadIds > 0) {
    warnings.push(`feedback references unknown leads: ${feedback.unknownLeadIds}`);
  }

  try {
    const queue = await getJson("/admin/feedback/review-queue?limit=0");
    lines.push(`Feedback review queue: pending=${Number(queue.total ?? 0)}`);
  } catch (error) {
    warnings.push(`cannot inspect feedback review queue: ${error instanceof Error ? error.message : String(error)}`);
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

  const uniqueNextActions = [...new Set(nextActions)];
  lines.push(`Next actions: ${uniqueNextActions.length}`);
  for (const action of uniqueNextActions) {
    lines.push(`  - ${action}`);
  }

  lines.push("");
  lines.push(blockers.length === 0 ? "Production status: ready to sell cautiously" : "Production status: not ready for expensive subscription");
  lines.push("Pilot can still be runnable while production is not ready.");

  console.log(lines.join("\n"));

  if (strict && blockers.length > 0) {
    process.exit(2);
  }
}

await main();
