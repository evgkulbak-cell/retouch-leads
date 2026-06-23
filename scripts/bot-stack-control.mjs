#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const dataDir = resolve(root, "data");
const logsDir = resolve(root, "logs");
const pidFile = resolve(dataDir, "bot-stack.pid");
const botRuntimeFile = resolve(dataDir, "bot-runtime.json");
const logFile = resolve(logsDir, "bot-stack.log");
const stackScript = resolve(root, "scripts/run-bot-stack.mjs");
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
  "BOT_AUTO_POST_EXCLUDE_SOURCE_IDS",
  "BOT_AUTO_POST_THREADS_SOURCE_IDS",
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

Object.assign(process.env, inheritedEnv);
Object.assign(process.env, projectRuntimeOverrides);

function readPid() {
  if (!existsSync(pidFile)) {
    return undefined;
  }

  const pid = Number(readFileSync(pidFile, "utf8").trim());
  return Number.isFinite(pid) && pid > 0 ? pid : undefined;
}

function isRunning(pid) {
  return processState(pid).running;
}

function processState(pid) {
  if (!pid) {
    return {
      running: false,
      signalable: false,
      code: "NO_PID",
      message: "pid file is missing"
    };
  }

  try {
    process.kill(pid, 0);
    return {
      running: true,
      signalable: true,
      code: "OK",
      message: "process is visible and signalable"
    };
  } catch (error) {
    if (error?.code === "EPERM") {
      return {
        running: true,
        signalable: false,
        code: "EPERM",
        message: "process is visible but this environment cannot signal it"
      };
    }

    return {
      running: false,
      signalable: false,
      code: error?.code ?? "UNKNOWN",
      message: error instanceof Error ? error.message : String(error)
    };
  }
}

function logLines(lines = 80) {
  if (!existsSync(logFile)) {
    return [];
  }

  return readFileSync(logFile, "utf8").split("\n").slice(-lines).filter(Boolean);
}

function tailLog(lines = 80) {
  return logLines(lines).join("\n").trim();
}

function envList(value) {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function setIntersection(left, right) {
  return [...left].filter((item) => right.has(item));
}

function deliveryStatus() {
  const tokenConfigured = Boolean(process.env.TELEGRAM_BOT_TOKEN);
  const targetConfigured = Boolean(process.env.TELEGRAM_TARGET_CHAT_ID?.trim());
  const allowedUsers = envList(process.env.TELEGRAM_ALLOWED_USER_IDS);
  const allowedUserCount = new Set(allowedUsers).size;
  const feedbackUsers = envList(process.env.TELEGRAM_FEEDBACK_USER_IDS);
  const effectiveFeedbackUsers = feedbackUsers.length > 0 ? feedbackUsers : allowedUsers.slice(0, 1);
  const feedbackDestinations = envList(process.env.TELEGRAM_FEEDBACK_DESTINATION_IDS);
  const effectiveFeedbackDestinations =
    feedbackDestinations.length > 0 ? feedbackDestinations : effectiveFeedbackUsers;
  const dryRun = (process.env.BOT_DRY_RUN ?? "false") !== "false" || !tokenConfigured;
  const deliveryDestinationIds = new Set(
    dryRun ? [] : targetConfigured ? [process.env.TELEGRAM_TARGET_CHAT_ID.trim()] : allowedUsers
  );
  const feedbackDestinationIds = new Set(effectiveFeedbackDestinations);
  const feedbackDeliveryOverlap = setIntersection(feedbackDestinationIds, deliveryDestinationIds);
  const destinationCount = deliveryDestinationIds.size;
  const mode = dryRun ? "dry_run" : targetConfigured ? "target_chat" : allowedUserCount > 0 ? "allowed_users" : "not_configured";
  const feedbackIsolation =
    feedbackDestinationIds.size === 0
      ? "not_configured"
      : destinationCount <= 1 && feedbackDeliveryOverlap.length === 0
        ? "single_destination"
        : feedbackDeliveryOverlap.length === 0
          ? "separate_admin_destination"
          : feedbackDeliveryOverlap.length === destinationCount && destinationCount > 0
            ? "overlaps_all_delivery_destinations"
            : "admin_subset_of_delivery_destinations";

  return [
    `telegramDelivery mode=${mode} destinations=${destinationCount} token=${tokenConfigured ? "set" : "not_set"} target=${targetConfigured ? "set" : "not_set"} allowedUsers=${allowedUserCount} dryRun=${dryRun}`,
    `telegramFeedback admins=${new Set(effectiveFeedbackUsers).size} destinations=${feedbackDestinationIds.size} explicitAdmins=${feedbackUsers.length > 0} explicitDestinations=${feedbackDestinations.length > 0}`,
    `telegramFeedbackIsolation isolation=${feedbackIsolation} deliveryOverlap=${feedbackDeliveryOverlap.length}/${destinationCount}`,
    deliveryLogStatus(),
    persistentDeliveryStatus()
  ]
    .filter(Boolean)
    .join("\n");
}

function persistentDeliveryStatus() {
  const leadStorePath = resolve(root, process.env.LEAD_STORE_FILE ?? "data/leads.json");

  if (!existsSync(leadStorePath)) {
    return undefined;
  }

  try {
    const payload = JSON.parse(readFileSync(leadStorePath, "utf8"));
    const leads = Array.isArray(payload.leads) ? payload.leads : [];
    const delivered = [];
    const announced = [];

    for (const lead of leads) {
      if (lead.announcedAt) {
        announced.push(lead);
      }

      for (const delivery of lead.announcementDeliveries ?? []) {
        if (delivery?.channel !== "telegram") {
          continue;
        }

        delivered.push({ lead, delivery });
      }
    }

    const deliveredLines = delivered
      .sort((left, right) => String(right.delivery.deliveredAt ?? "").localeCompare(String(left.delivery.deliveredAt ?? "")))
      .slice(0, 6)
      .map(
        ({ lead, delivery }) =>
          `  ${lead.id} source=${lead.sourceId} destination=${delivery.destinationLabel ?? "unknown"} messageId=${delivery.messageId ?? "unknown"} deliveredAt=${delivery.deliveredAt ?? "unknown"}`
      );
    const announcedLines = announced
      .sort((left, right) => String(right.announcedAt ?? "").localeCompare(String(left.announcedAt ?? "")))
      .slice(0, 5)
      .map((lead) => `  ${lead.id} source=${lead.sourceId} score=${lead.score} announcedAt=${lead.announcedAt}`);

    return [
      deliveredLines.length
        ? `telegramPersistentLastDelivered:\n${deliveredLines.join("\n")}`
        : "telegramPersistentLastDelivered=none",
      announcedLines.length ? `telegramPersistentLastAnnounced:\n${announcedLines.join("\n")}` : undefined
    ]
      .filter(Boolean)
      .join("\n");
  } catch (error) {
    return `telegramPersistentDeliveryStatus=unreadable ${error instanceof Error ? error.message : String(error)}`;
  }
}

function deliveryLogStatus() {
  const lines = logLines(8000);
  const sent = [];
  const delivered = [];
  const failures = [];

  for (const line of lines) {
    const sentMatch = line.match(
      /Telegram auto-post sent lead=(\S+) source=(\S+) score=(\S+)(?: destinations=(\S+))?/
    );

    if (sentMatch) {
      sent.push(
        `  ${sentMatch[1]} source=${sentMatch[2]} score=${sentMatch[3]} destinations=${sentMatch[4] ?? "unknown"}`
      );
    }

    const deliveredMatch = line.match(
      /Telegram auto-post delivered lead=(\S+) source=(\S+) destination=(\S+) messageId=(\S+)/
    );

    if (deliveredMatch) {
      delivered.push(
        `  ${deliveredMatch[1]} source=${deliveredMatch[2]} destination=${deliveredMatch[3]} messageId=${deliveredMatch[4]}`
      );
    }

    const failureMatch = line.match(/Failed to send lead (\S+) to one Telegram destination/);

    if (failureMatch) {
      failures.push(`  ${failureMatch[1]}`);
    }
  }

  return [
    sent.length ? `telegramLastSent:\n${sent.slice(-5).join("\n")}` : "telegramLastSent=none_in_recent_log",
    delivered.length ? `telegramLastDelivered:\n${delivered.slice(-6).join("\n")}` : "telegramLastDelivered=none_in_recent_log",
    failures.length
      ? `telegramRecentSendFailures count=${failures.length} last=${failures[failures.length - 1].trim()}`
      : "telegramRecentSendFailures count=0"
  ].join("\n");
}

function autoPostRuntimeStatus() {
  const startedLine = logLines(20000)
    .reverse()
    .find((line) => line.includes("Telegram auto-post started:"));

  if (!startedLine) {
    return "autoPostRuntime=unknown no_start_line_in_recent_log";
  }

  const match = startedLine.match(
    /fullInterval=([^,]+), fastInterval=([^,]+), marketInterval=([^,]+), threadsInterval=([^,]+), sendInterval=([^,\s]+)/
  );

  if (!match) {
    return "autoPostRuntime=unknown unparsable_start_line";
  }

  return `autoPostRuntime full=${match[1]} fast=${match[2]} market=${match[3]} threads=${match[4]} send=${match[5]}`;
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
  if (!existsSync(botRuntimeFile)) {
    return "botRuntime status=unknown manifest=missing";
  }

  try {
    const runtime = JSON.parse(readFileSync(botRuntimeFile, "utf8"));
    const latestSourceMtimeMs = latestMtimeMs([resolve(root, "apps/bot/src")]);
    const startedAtMs = Date.parse(runtime.startedAt ?? "");
    const stale = Number.isFinite(startedAtMs) && latestSourceMtimeMs > startedAtMs + 2_000;

    return [
      `botRuntime status=${stale ? "maybe_stale" : "ok"}`,
      `pid=${runtime.pid ?? "unknown"}`,
      `startedAt=${runtime.startedAt ?? "unknown"}`,
      `latestSourceModifiedAt=${latestSourceMtimeMs ? new Date(latestSourceMtimeMs).toISOString() : "unknown"}`,
      `mode=${runtime.productionRuntimeMode ?? "unknown"}`,
      `container=${runtime.containerDetected === true ? "yes" : "no"}`,
      `dryRun=${runtime.dryRun}`,
      `autoPostEnabled=${runtime.autoPostEnabled}`
    ].join(" ");
  } catch (error) {
    return `botRuntime status=unknown manifest=unreadable error=${error instanceof Error ? error.message : String(error)}`;
  }
}

function topCounts(counts, limit = 5) {
  const lines = Object.entries(counts ?? {})
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([key, value]) => `${key}=${value}`);

  return lines.length ? lines.join(" ") : undefined;
}

async function health() {
  const apiUrl = process.env.API_URL ?? `http://localhost:${process.env.API_PORT ?? "4310"}`;

  try {
    const response = await fetch(`${apiUrl}/health`);
    return response.ok ? `API OK ${apiUrl}` : `API BAD ${response.status} ${apiUrl}`;
  } catch (error) {
    return `API DOWN ${apiUrl}: ${error instanceof Error ? error.message : String(error)}`;
  }
}

async function autoPostCandidateStatus() {
  const apiUrl = process.env.API_URL ?? `http://localhost:${process.env.API_PORT ?? "4310"}`;
  const minScore = Number(process.env.BOT_AUTO_POST_MIN_SCORE ?? 35);
  const includeDemo = process.env.BOT_INCLUDE_DEMO === "true";
  const includeUnknownDates = process.env.BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES === "true";
  const maxAgeHours = Math.max(Number(process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1);
  const params = new URLSearchParams({
    minScore: String(minScore),
    includeDemo: String(includeDemo),
    includeUnknownDates: String(includeUnknownDates),
    maxAgeHours: String(maxAgeHours),
    sampleLimit: "5"
  });
  const excludedSourceIds = envList(process.env.BOT_AUTO_POST_EXCLUDE_SOURCE_IDS);

  if (excludedSourceIds.length > 0) {
    params.set("excludeSourceIds", excludedSourceIds.join(","));
  }

  try {
    const response = await fetch(`${apiUrl}/admin/autopost/diagnostics?${params.toString()}`);

    if (!response.ok) {
      return `autoPostCandidates=unknown API ${response.status}`;
    }

    const payload = await response.json();
    const rejected = payload.totals?.rejectedByReason ?? {};
    const inventory = payload.inventory;
    const freshByStatus = inventory?.freshByStatus ?? {};
    const freshQualifiedByStatus = inventory?.freshQualifiedByStatus ?? {};
    const freshQualifiedSourceLine = topCounts(inventory?.freshQualifiedBySource, 8);
    const lowScoreSourceLine = topCounts(payload.rejectedByReasonSource?.low_score, 8);
    const excludedSourceLine = topCounts(payload.rejectedByReasonSource?.excluded_source, 8);
    const offTopicSourceLine = topCounts(payload.rejectedByReasonSource?.off_topic, 8);
    const preview = (payload.candidatePreview ?? [])
      .slice(0, 5)
      .map((lead) => `  ${lead.score} ${lead.sourceId} ${lead.postedAt} ${lead.title}`)
      .join("\n");
    const lowScorePreview = (payload.rejectedPreviewByReason?.low_score ?? [])
      .slice(0, 8)
      .map((item) => `  ${item.lead.score} ${item.lead.sourceId} ${item.lead.postedAt} ${item.lead.title}`)
      .join("\n");
    const rejectedPreview = (payload.rejectedPreview ?? [])
      .slice(0, 5)
      .map((item) => `  ${item.reason} ${item.lead.score} ${item.lead.sourceId} ${item.lead.postedAt} ${item.lead.title}`)
      .join("\n");
    const rejectionLine = [
      `lowScore=${rejected.low_score ?? 0}`,
      `excluded=${rejected.excluded_source ?? 0}`,
      `offTopic=${rejected.off_topic ?? 0}`,
      `tooOld=${rejected.too_old ?? 0}`,
      `unknownDate=${rejected.unknown_date ?? 0}`,
      `invalidDate=${rejected.invalid_date ?? 0}`,
      `status=${rejected.status ?? 0}`,
      `demo=${rejected.demo ?? 0}`
    ].join(" ");

    return [
      `autoPostCandidates=${payload.totals?.candidates ?? 0}`,
      `autoPostUnannounced=${payload.totals?.unannounced ?? "unknown"} rejected=${payload.totals?.rejected ?? "unknown"} ${rejectionLine}`,
      inventory
        ? `autoPostInventory total=${inventory.total} fresh=${inventory.fresh} freshUnannounced=${inventory.freshUnannounced} freshAnnounced=${inventory.freshAnnounced} freshReserved=${inventory.freshReserved} freshStatus new=${freshByStatus.new ?? 0} triaged=${freshByStatus.triaged ?? 0} claimed=${freshByStatus.claimed ?? 0} rejected=${freshByStatus.rejected ?? 0} archived=${freshByStatus.archived ?? 0}`
        : undefined,
      inventory
        ? `autoPostQualified fresh=${inventory.freshQualified ?? 0} unannounced=${inventory.freshQualifiedUnannounced ?? 0} announced=${inventory.freshQualifiedAnnounced ?? 0} reserved=${inventory.freshQualifiedReserved ?? 0} sendable=${inventory.freshQualifiedSendable ?? 0} status new=${freshQualifiedByStatus.new ?? 0} triaged=${freshQualifiedByStatus.triaged ?? 0} claimed=${freshQualifiedByStatus.claimed ?? 0} rejected=${freshQualifiedByStatus.rejected ?? 0} archived=${freshQualifiedByStatus.archived ?? 0}`
        : undefined,
      freshQualifiedSourceLine ? `autoPostQualifiedSources ${freshQualifiedSourceLine}` : undefined,
      lowScoreSourceLine ? `autoPostLowScoreSources ${lowScoreSourceLine}` : undefined,
      excludedSourceLine ? `autoPostPremiumExcludedSources ${excludedSourceLine}` : undefined,
      offTopicSourceLine ? `autoPostOffTopicSources ${offTopicSourceLine}` : undefined,
      lowScorePreview ? `autoPostLowScorePreview:\n${lowScorePreview}` : undefined,
      preview,
      !preview && rejectedPreview ? `autoPostRejectedPreview:\n${rejectedPreview}` : undefined
    ]
      .filter(Boolean)
      .join("\n");
  } catch (error) {
    return `autoPostCandidates=unknown ${error instanceof Error ? error.message : String(error)}`;
  }
}

function formatSourceLine(source) {
  const checked = source.run?.lastCheckedAt ?? (source.kind === "manual" ? "event-driven" : "never");
  const collected = source.run?.lastCollected ?? "?";
  const imported = source.run?.lastImported ?? "?";
  const lastLead = source.lastLeadAt ? ` lastLead=${formatLeadAge(source.lastLeadAt)}` : " lastLead=none";
  const lastQualifiedLead = source.lastQualifiedLeadAt
    ? ` qualifiedLead=${formatLeadAge(source.lastQualifiedLeadAt)}`
    : " qualifiedLead=none";
  const config = ["waiting", "event"].includes(source.configuration?.status)
    ? ` ${source.configuration.status}=${source.configuration.message ?? "configuration required"}`
    : "";
  const error = source.run?.lastError ? ` error=${source.run.lastError}` : "";
  return `  ${source.id} status=${source.run?.status ?? "never"} checked=${checked} collected=${collected} imported=${imported}${lastLead}${lastQualifiedLead}${config}${error}`;
}

function formatLeadAge(value) {
  const parsed = Date.parse(value);

  if (!Number.isFinite(parsed)) {
    return "invalid";
  }

  const diffMinutes = Math.max(Math.floor((Date.now() - parsed) / 60_000), 0);

  if (diffMinutes < 60) {
    return `${diffMinutes}m`;
  }

  const diffHours = Math.floor(diffMinutes / 60);

  if (diffHours < 48) {
    return `${diffHours}h`;
  }

  return `${Math.floor(diffHours / 24)}d`;
}

async function sourceStatus() {
  const apiUrl = process.env.API_URL ?? `http://localhost:${process.env.API_PORT ?? "4310"}`;

  try {
    const response = await fetch(`${apiUrl}/sources`);

    if (!response.ok) {
      return `sourceStatus=unknown API ${response.status}`;
    }

    const payload = await response.json();
    const activeSources = (payload.items ?? []).filter((source) => source.enabled);
    const collectableSources = activeSources.filter((source) => source.collectable);
    const errorSources = activeSources.filter((source) => source.run?.status === "error");
    const waitingSources = activeSources.filter((source) => source.configuration?.status === "waiting");
    const neverSources = activeSources.filter((source) => (source.run?.status ?? "never") === "never" && source.kind !== "manual");
    const maxAgeHours = Math.max(Number(process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1);
    const maxLeadAgeMs = maxAgeHours * 60 * 60 * 1000;
    const realActiveSources = activeSources.filter((source) => source.id !== "demo-feed");
    const sourcesWithLeads = realActiveSources.filter((source) => source.lastLeadAt);
    const sourcesWithQualifiedLeads = realActiveSources.filter((source) => source.lastQualifiedLeadAt);
    const freshLeadSources = sourcesWithLeads.filter((source) => {
      const lastLeadAt = Date.parse(source.lastLeadAt ?? "");
      return Number.isFinite(lastLeadAt) && Date.now() - lastLeadAt <= maxLeadAgeMs;
    });
    const freshQualifiedLeadSources = sourcesWithQualifiedLeads.filter((source) => {
      const lastLeadAt = Date.parse(source.lastQualifiedLeadAt ?? "");
      return Number.isFinite(lastLeadAt) && Date.now() - lastLeadAt <= maxLeadAgeMs;
    });
    const latestLeads = sourcesWithLeads
      .slice()
      .sort((left, right) => Date.parse(right.lastLeadAt ?? "") - Date.parse(left.lastLeadAt ?? ""))
      .slice(0, 10)
      .map(formatSourceLine)
      .join("\n");
    const latestQualifiedLeads = sourcesWithQualifiedLeads
      .slice()
      .sort((left, right) => Date.parse(right.lastQualifiedLeadAt ?? "") - Date.parse(left.lastQualifiedLeadAt ?? ""))
      .slice(0, 10)
      .map(formatSourceLine)
      .join("\n");
    const recentErrors = errorSources.slice(0, 10).map(formatSourceLine).join("\n");
    const waiting = waitingSources.slice(0, 10).map(formatSourceLine).join("\n");

    return [
      `sourceStatus collectable=${collectableSources.length} active=${activeSources.length} errors=${errorSources.length} waiting=${waitingSources.length} never=${neverSources.length}`,
      `sourceFreshness freshLeadSources<=${maxAgeHours}h=${freshLeadSources.length} withLeads=${sourcesWithLeads.length} withoutLeads=${realActiveSources.length - sourcesWithLeads.length}`,
      `sourceQualifiedFreshness freshQualifiedLeadSources<=${maxAgeHours}h=${freshQualifiedLeadSources.length} withQualifiedLeads=${sourcesWithQualifiedLeads.length} withoutQualifiedLeads=${realActiveSources.length - sourcesWithQualifiedLeads.length}`,
      latestQualifiedLeads ? `sourceLatestQualifiedLeads:\n${latestQualifiedLeads}` : undefined,
      latestLeads ? `sourceLatestLeads:\n${latestLeads}` : undefined,
      waiting ? `sourceWaiting:\n${waiting}` : undefined,
      recentErrors ? `sourceErrors:\n${recentErrors}` : undefined
    ]
      .filter(Boolean)
      .join("\n");
  } catch (error) {
    return `sourceStatus=unknown ${error instanceof Error ? error.message : String(error)}`;
  }
}

function start() {
  const existingPid = readPid();

  if (isRunning(existingPid)) {
    console.log(`bot stack already running pid=${existingPid}`);
    return;
  }

  mkdirSync(dataDir, { recursive: true });
  mkdirSync(logsDir, { recursive: true });

  const out = openSync(logFile, "a");
  const child = spawn(process.execPath, [stackScript], {
    cwd: root,
    detached: true,
    stdio: ["ignore", out, out],
    env: process.env
  });

  child.unref();
  writeFileSync(pidFile, `${child.pid}\n`);
  console.log(`bot stack started pid=${child.pid}`);
  console.log(`log=${logFile}`);
}

function stop() {
  const pid = readPid();

  if (!isRunning(pid)) {
    console.log("bot stack is not running");
    return true;
  }

  try {
    process.kill(-pid, "SIGTERM");
    console.log(`bot stack stop signal sent pid=${pid}`);
    return true;
  } catch (groupError) {
    try {
      process.kill(pid, "SIGTERM");
      console.log(`bot stack stop signal sent pid=${pid}`);
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.log(
        `bot stack stop failed pid=${pid}: ${reason}`
      );
      if ((error)?.code === "EPERM") {
        console.log("bot stack restart is blocked: current environment cannot signal the existing process");
      }
      return false;
    }
  }
}

async function status() {
  const pid = readPid();
  const state = processState(pid);
  console.log(`pid=${pid ?? "<none>"}`);
  console.log(`running=${state.running}`);
  console.log(`processAccess=${state.code} signalable=${state.signalable} note=${state.message}`);
  console.log(await health());
  console.log(autoPostRuntimeStatus());
  console.log(botRuntimeStatus());
  console.log(deliveryStatus());
  console.log(await autoPostCandidateStatus());
  console.log(await sourceStatus());

  const log = tailLog(60);

  if (log) {
    console.log("\n--- log tail ---");
    console.log(log);
  }
}

async function main() {
  const command = process.argv[2] ?? "status";

  if (command === "start") {
    start();
    return;
  }

  if (command === "stop") {
    stop();
    return;
  }

  if (command === "restart") {
    const stopped = stop();
    if (!stopped) {
      process.exitCode = 1;
      return;
    }
    setTimeout(start, 2_000);
    return;
  }

  if (command === "status") {
    await status();
    return;
  }

  console.error("Usage: node scripts/bot-stack-control.mjs <start|stop|restart|status>");
  process.exit(1);
}

await main();
