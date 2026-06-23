import { createHash } from "node:crypto";
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  claimLead,
  collectAllSources,
  collectSource,
  fetchAutoPostDiagnostics,
  fetchAutoPostPreview,
  fetchFeedbackReviewQueue,
  fetchLead,
  fetchRuntimeDisabledSources,
  fetchSources,
  fetchTopLeads,
  markLeadAnnounced,
  recordLeadDelivery,
  setSourceDisabled,
  updateLeadStatus
} from "./api.js";
import {
  buildLeadKeyboard,
  escapeHtml,
  formatFatSourcesMessage,
  formatBotStatusMessage,
  formatLeadMessage,
  formatProductionReadinessMessage,
  formatQueueMessage,
  formatSourceAdminMessage,
  formatSourceHealthAlert,
  formatSourcesMessage,
  formatWaitingSourcesSetupMessage
} from "./format.js";
import { applyProjectRuntimeOverrides } from "./runtimeEnv.js";
import { canRunWithoutTelegramToken, isPollingEnabled } from "./runtimeMode.js";
import { resolveRuntimePaths } from "./runtimePaths.js";
import { evaluateSourceHealthTransition, type SourceHealthState } from "./sourceHealth.js";
import { TelegramClient } from "./telegram.js";
import type { AnnouncementDelivery, AutoPostPreview, CollectionResult, Lead, SourceSummary, TelegramUpdate } from "./types.js";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const projectEnvFiles = [resolve(projectRoot, ".env"), resolve(projectRoot, ".env.local")];
const inheritedEnv = { ...process.env };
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
];
const defaultThreadsSourceIds = ["threads-keyword-search"];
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
const fatSourceAliases = new Map([
  ["brave", "brave-search-retouch-jobs"],
  ["brave-search", "brave-search-retouch-jobs"],
  ["firecrawl", "firecrawl-search-retouch-jobs"],
  ["firecrawl-search", "firecrawl-search-retouch-jobs"],
  ["custom", "custom-retouch-feeds"],
  ["feeds", "custom-retouch-feeds"],
  ["upwork", "upwork-photo-jobs"],
  ["fiverr", "fiverr-photo-briefs"],
  ["threads", "threads-keyword-search"],
  ["adzuna", "adzuna-photo-jobs"],
  ["jooble", "jooble-photo-jobs"],
  ["superjob", "superjob-retoucher-jobs"]
]);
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
  "BOT_SOURCE_HEALTH_ERROR_THRESHOLD",
  "BOT_POLLING_ENABLED",
  "BOT_DRY_RUN"
]);
const projectRuntimeOverrides: Record<string, string> = {};

for (const envFile of projectEnvFiles) {
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
    Object.assign(projectRuntimeOverrides, readEnvOverrides(envFile, projectRuntimeOverrideNames));
  }
}

applyProjectRuntimeOverrides(process.env, projectRuntimeOverrides, inheritedEnv);

const runtimePaths = resolveRuntimePaths(projectRoot);
const botLockFile = runtimePaths.lockFile;
const botRuntimeFile = runtimePaths.runtimeFile;
const leadFeedbackFile = runtimePaths.feedbackFile;
const token = process.env.TELEGRAM_BOT_TOKEN;
const targetChatId = process.env.TELEGRAM_TARGET_CHAT_ID;
const dryRun = process.env.BOT_DRY_RUN !== "false" || !token;
const exposeSourceUrls = process.env.BOT_EXPOSE_SOURCE_URLS === "true";
const includeDemo = process.env.BOT_INCLUDE_DEMO === "true";
const collectOnLatest = process.env.BOT_COLLECT_ON_LATEST !== "false";
const autoPostEnabled = process.env.BOT_AUTO_POST_ENABLED === "true";
const autoPostCollect = process.env.BOT_AUTO_POST_COLLECT !== "false";
const autoPostIntervalMs = intervalMs("BOT_AUTO_POST_INTERVAL_SECONDS", 300, 60);
const autoPostFastIntervalMs = intervalMs("BOT_AUTO_POST_FAST_INTERVAL_SECONDS", 30, 30);
const autoPostMarketIntervalMs = intervalMs("BOT_AUTO_POST_MARKET_INTERVAL_SECONDS", 30, 30);
const autoPostThreadsIntervalMs = intervalMs("BOT_AUTO_POST_THREADS_INTERVAL_SECONDS", 240, 60);
const autoPostSendIntervalMs = intervalMs("BOT_AUTO_POST_SEND_INTERVAL_SECONDS", 5, 5);
const autoPostSourceConcurrency = integerEnv("BOT_AUTO_POST_SOURCE_CONCURRENCY", 4, 1, 8);
const autoPostMinScore = Number(process.env.BOT_AUTO_POST_MIN_SCORE ?? 35);
const autoPostLimit = Math.max(Number(process.env.BOT_AUTO_POST_LIMIT ?? 0), 0);
const autoPostMaxAgeHours = Math.max(Number(process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1);
const autoPostIncludeUnknownDates = process.env.BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES === "true";
const autoPostFastSourceIds = envList("BOT_AUTO_POST_FAST_SOURCE_IDS", ["telegram-public-watchlist"]);
const autoPostMarketSourceIds = uniqueItems([
  ...defaultMarketSourceIds,
  ...envList("BOT_AUTO_POST_MARKET_SOURCE_IDS")
]);
const autoPostThreadsSourceIds = envList("BOT_AUTO_POST_THREADS_SOURCE_IDS", defaultThreadsSourceIds);
const autoPostDynamicMarketSources = process.env.BOT_AUTO_POST_DYNAMIC_MARKET_SOURCES !== "false";
const sourceHealthAlertsEnabled = process.env.BOT_SOURCE_HEALTH_ALERTS_ENABLED !== "false";
const sourceHealthIntervalMs = intervalMs("BOT_SOURCE_HEALTH_INTERVAL_SECONDS", 300, 60);
const sourceHealthErrorThreshold = integerEnv("BOT_SOURCE_HEALTH_ERROR_THRESHOLD", 2, 1, 10);
const pollingEnabled = isPollingEnabled(process.env);
const pollingConflictBackoffMs = intervalMs("BOT_POLLING_CONFLICT_BACKOFF_SECONDS", 300, 60);
const allowedUserIds = new Set(
  (process.env.TELEGRAM_ALLOWED_USER_IDS ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
);
const feedbackUserIds = new Set(envList("TELEGRAM_FEEDBACK_USER_IDS", [...allowedUserIds].slice(0, 1)));
const feedbackDestinationIds = new Set(envList("TELEGRAM_FEEDBACK_DESTINATION_IDS", [...feedbackUserIds]));
const allowUnverified = process.env.BOT_ALLOW_UNVERIFIED === "true";
const runningCollectors = new Set<string>();
const sourceHealthById = new Map<string, SourceHealthState>();
const deliveredDestinationKeysByLeadId = new Map<string, Set<string>>();
let sendCandidatesRunning = false;
let botLockFd: number | undefined;

function readEnvOverrides(filePath: string, names: Set<string>): Record<string, string> {
  const result: Record<string, string> = {};

  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);

    if (!match || !names.has(match[1])) {
      continue;
    }

    result[match[1]] = match[2].replace(/^['"]|['"]$/g, "").trim();
  }

  return result;
}

function isPidRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as { code?: string })?.code === "EPERM";
  }
}

function readLockPid(): number | undefined {
  if (!existsSync(botLockFile)) {
    return undefined;
  }

  const match = readFileSync(botLockFile, "utf8").match(/pid=(\d+)/);
  const pid = match ? Number(match[1]) : undefined;
  if (pid === undefined || !Number.isFinite(pid) || pid <= 0) {
    return undefined;
  }

  return pid;
}

function acquireBotLock(): boolean {
  mkdirSync(dirname(botLockFile), { recursive: true });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      botLockFd = openSync(botLockFile, "wx");
      writeFileSync(botLockFd, `pid=${process.pid}\nstartedAt=${new Date().toISOString()}\n`);
      return true;
    } catch (error) {
      if ((error as { code?: string })?.code !== "EEXIST") {
        throw error;
      }

      const existingPid = readLockPid();

      if (existingPid && isPidRunning(existingPid)) {
        console.log(`Telegram bot instance already running pid=${existingPid}; exiting duplicate process.`);
        return false;
      }

      rmSync(botLockFile, { force: true });
    }
  }

  return false;
}

function releaseBotLock() {
  if (botLockFd === undefined) {
    return;
  }

  try {
    closeSync(botLockFd);
  } catch {
    // Process is exiting.
  }

  botLockFd = undefined;
  rmSync(botLockFile, { force: true });
}

function installBotLockReleaseHandlers() {
  process.once("exit", releaseBotLock);

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      releaseBotLock();
      process.exit(0);
    });
  }
}

function latestMtimeMs(paths: string[]): number {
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

function isIgnoredBotRuntimePath(path: string): boolean {
  return path.endsWith(".test.ts") || path.includes("/apps/bot/src/scripts/");
}

function containerDetected(): boolean {
  return Boolean(process.env.KUBERNETES_SERVICE_HOST || process.env.CONTAINER);
}

function writeBotRuntimeMetadata() {
  const startedAt = new Date().toISOString();
  const latestSourceMtimeMs = latestMtimeMs([resolve(projectRoot, "apps/bot/src")]);
  const payload = {
    pid: process.pid,
    startedAt,
    nodeEnv: process.env.NODE_ENV ?? null,
    productionRuntimeMode: process.env.PRODUCTION_RUNTIME_MODE ?? null,
    containerDetected: containerDetected(),
    latestSourceModifiedAt: latestSourceMtimeMs ? new Date(latestSourceMtimeMs).toISOString() : null,
    autoPostEnabled,
    dryRun,
    sendIntervalSeconds: autoPostSendIntervalMs / 1000,
    fullIntervalSeconds: autoPostIntervalMs / 1000,
    fastIntervalSeconds: autoPostFastIntervalMs / 1000,
    marketIntervalSeconds: autoPostMarketIntervalMs / 1000
  };

  mkdirSync(dirname(botRuntimeFile), { recursive: true });
  writeFileSync(botRuntimeFile, `${JSON.stringify(payload, null, 2)}\n`);
}

function intervalMs(name: string, fallbackSeconds: number, minSeconds: number): number {
  const parsed = Number(process.env[name] ?? fallbackSeconds);
  const seconds = Number.isFinite(parsed) ? parsed : fallbackSeconds;

  return Math.max(seconds, minSeconds) * 1000;
}

function integerEnv(name: string, fallback: number, min: number, max: number): number {
  const parsed = Number(process.env[name] ?? fallback);
  const value = Number.isFinite(parsed) ? Math.floor(parsed) : fallback;

  return Math.min(Math.max(value, min), max);
}

function envList(name: string, fallback: string[] = []): string[] {
  const raw = process.env[name];

  if (raw === undefined) {
    return fallback;
  }

  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function currentRuntimeOverride(name: string): string | undefined {
  let result: string | undefined;

  for (const envFile of projectEnvFiles) {
    if (!existsSync(envFile)) {
      continue;
    }

    const value = readEnvOverrides(envFile, new Set([name]))[name];

    if (value !== undefined) {
      result = value;
    }
  }

  return result ?? process.env[name];
}

function currentEnvList(name: string, fallback: string[] = []): string[] {
  const raw = currentRuntimeOverride(name);

  if (raw === undefined) {
    return fallback;
  }

  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function currentAutoPostExcludeSourceIds(): string[] {
  return currentEnvList("BOT_AUTO_POST_EXCLUDE_SOURCE_IDS");
}

function uniqueItems(items: string[]): string[] {
  return [...new Set(items.filter(Boolean))];
}

async function mapWithConcurrency<T>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<void>
): Promise<void> {
  let nextIndex = 0;
  const workerCount = Math.min(concurrency, items.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIndex < items.length) {
      const item = items[nextIndex] as T;
      nextIndex += 1;
      await mapper(item);
    }
  });

  await Promise.all(workers);
}

function isAllowed(userId: number): boolean {
  return allowUnverified || allowedUserIds.has(String(userId));
}

function isFeedbackAdmin(userId: number): boolean {
  return isAllowed(userId) && feedbackUserIds.has(String(userId));
}

function isFeedbackDestination(destination: number | string): boolean {
  return feedbackDestinationIds.has(String(destination));
}

function userLabel(user: { id: number; first_name?: string; username?: string }): string {
  return user.username ? `@${user.username}` : `${user.first_name ?? "telegram"}:${user.id}`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeCommand(value: string): string {
  return value.split("@")[0].toLowerCase();
}

function parseLimit(value: string | undefined, fallback = 5): number {
  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.max(Math.min(Math.trunc(parsed), 20), 1);
}

function autoPostDestinations(): Array<number | string> {
  if (targetChatId) {
    return [targetChatId];
  }

  return [...allowedUserIds];
}

function feedbackDestinations(): Array<number | string> {
  return [...feedbackDestinationIds];
}

function deliveryDestinationKey(destination: number | string): string {
  return createHash("sha256").update(String(destination)).digest("hex").slice(0, 16);
}

function maskDestination(destination: number | string): string {
  const value = String(destination);

  if (value.length <= 4) {
    return "***";
  }

  return `${value.slice(0, 2)}...${value.slice(-2)}`;
}

function truncateText(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1).trim()}…` : value;
}

function sendTestDestination(): number | string | undefined {
  if (targetChatId) {
    return targetChatId;
  }

  return autoPostDestinations()[0] ?? (dryRun ? "dry-run" : undefined);
}

function printDryRunLead(lead: Lead) {
  console.log("----- TELEGRAM DRY RUN -----");
  console.log(formatLeadMessage(lead));
  console.log(JSON.stringify(buildLeadKeyboard(lead, exposeSourceUrls, { includeFeedbackControls: true }), null, 2));
}

async function loadFreshTopLeads(limit = 5) {
  if (collectOnLatest) {
    await collectAllSources();
  }

  return fetchTopLeads(limit, {
    includeDemo,
    minScore: autoPostMinScore,
    maxAgeHours: autoPostMaxAgeHours,
    includeUnknownDates: autoPostIncludeUnknownDates,
    excludeSourceIds: currentAutoPostExcludeSourceIds(),
    status: "new"
  });
}

async function sendLead(
  client: TelegramClient | undefined,
  chatId: number | string,
  lead: Lead,
  options: { includeFeedbackControls?: boolean } = {}
) {
  if (dryRun || !client) {
    printDryRunLead(lead);
    return undefined;
  }

  const response = await client.sendMessage(
    chatId,
    formatLeadMessage(lead),
    buildLeadKeyboard(lead, exposeSourceUrls, options)
  );
  return { messageId: response.result.message_id };
}

async function sendOperationalMessage(client: TelegramClient | undefined, text: string, label: string) {
  const destinations = autoPostDestinations();

  if (dryRun || !client) {
    console.log("----- TELEGRAM OPERATIONAL DRY RUN -----");
    console.log(text);
    return;
  }

  if (destinations.length === 0) {
    console.log(`Telegram ${label} skipped: no destination configured`);
    return;
  }

  for (const destination of destinations) {
    try {
      await client.sendMessage(destination, text);
    } catch (error) {
      console.error(`Failed to send ${label} to ${destination}`, error);
    }
  }
}

async function sendDigest(client: TelegramClient | undefined, chatId: number | string, limit = 5) {
  const leads = await loadFreshTopLeads(limit);

  if (leads.length === 0) {
    if (dryRun || !client) {
      console.log("No leads found for current filters");
    } else {
      await client.sendMessage(chatId, "Пока нет заявок в текущем фильтре.");
    }
    return;
  }

  for (const lead of leads) {
    await sendLead(client, chatId, lead, { includeFeedbackControls: isFeedbackDestination(chatId) });
  }
}

async function sendAdminDigest(client: TelegramClient | undefined, chatId: number | string, limit = 5) {
  const destinations = feedbackDestinations();

  if (destinations.length === 0) {
    await client?.sendMessage(chatId, "Не настроены TELEGRAM_FEEDBACK_DESTINATION_IDS.");
    return;
  }

  const leads = await loadFreshTopLeads(limit);

  if (leads.length === 0) {
    if (dryRun || !client) {
      console.log("No admin preview leads found for current filters");
    } else {
      await client.sendMessage(chatId, "Пока нет заявок для admin preview в текущем фильтре.");
    }
    return;
  }

  for (const destination of destinations) {
    if (!dryRun && client) {
      await client.sendMessage(
        destination,
        [
          "<b>Admin preview</b>",
          `Заявок: ${leads.length}`,
          "Не помечает заявки как announced и не отправляет ретушерам."
        ].join("\n")
      );
    }

    for (const lead of leads) {
      await sendLead(client, destination, lead, { includeFeedbackControls: true });
    }
  }

  if (!dryRun && client && !isFeedbackDestination(chatId)) {
    await client.sendMessage(chatId, `Admin preview отправлен в feedback destinations: ${destinations.length}.`);
  }
}

async function sendFeedbackSmokeTest(client: TelegramClient | undefined) {
  const destinations = feedbackDestinations();
  const text = [
    "<b>Smoke-test Telegram доставки</b>",
    "Это служебная проверка только для feedback/admin destinations.",
    "Ретушерам это сообщение не отправляется.",
    `Время: ${new Date().toISOString()}`
  ].join("\n");

  if (destinations.length === 0) {
    throw new Error("No TELEGRAM_FEEDBACK_DESTINATION_IDS configured.");
  }

  if (dryRun || !client) {
    console.log("----- TELEGRAM FEEDBACK SMOKE DRY RUN -----");
    console.log(`destinations=${destinations.map(maskDestination).join(",")}`);
    console.log(text);
    return;
  }

  for (const destination of destinations) {
    const response = await client.sendMessage(destination, text);
    console.log(
      `Telegram feedback smoke delivered destination=${maskDestination(destination)} messageId=${response.result.message_id ?? "unknown"}`
    );
  }
}

async function sendLeadToDestinations(client: TelegramClient | undefined, lead: Lead) {
  const destinations = autoPostDestinations();
  const destinationKeys = new Set(destinations.map(deliveryDestinationKey));
  const persistedDeliveries = (lead.announcementDeliveries ?? []).filter((delivery) => delivery.channel === "telegram");
  const persistedDestinationKeys = new Set(persistedDeliveries.map((delivery) => delivery.destinationKey));
  const deliveredDestinationKeys = deliveredDestinationKeysByLeadId.get(lead.id) ?? new Set<string>();
  for (const persistedDestinationKey of persistedDestinationKeys) {
    deliveredDestinationKeys.add(persistedDestinationKey);
  }
  const deliveredBefore = deliveredDestinationKeys.size;
  const newDeliveries: AnnouncementDelivery[] = [];

  for (const destination of destinations) {
    const destinationKey = deliveryDestinationKey(destination);

    if (deliveredDestinationKeys.has(destinationKey)) {
      continue;
    }

    try {
      const delivery = await sendLead(client, destination, lead, {
        includeFeedbackControls: isFeedbackDestination(destination)
      });
      if (delivery) {
        const announcementDelivery: AnnouncementDelivery = {
          channel: "telegram",
          destinationKey,
          destinationLabel: maskDestination(destination),
          messageId: delivery.messageId ? String(delivery.messageId) : undefined,
          deliveredAt: new Date().toISOString()
        };
        deliveredDestinationKeys.add(destinationKey);
        newDeliveries.push(announcementDelivery);
        try {
          await recordLeadDelivery(lead.id, announcementDelivery);
        } catch (error) {
          console.error(`Failed to persist Telegram delivery receipt for lead ${lead.id}`, error);
        }
        console.log(
          `Telegram auto-post delivered lead=${lead.id} source=${lead.sourceId} destination=${maskDestination(destination)} messageId=${delivery.messageId ?? "unknown"}`
        );
      }
    } catch (error) {
      console.error(`Failed to send lead ${lead.id} to one Telegram destination`, error);
    }
  }

  if (deliveredDestinationKeys.size > 0 && deliveredDestinationKeys.size < destinationKeys.size) {
    deliveredDestinationKeysByLeadId.set(lead.id, deliveredDestinationKeys);
    console.log(
      `Telegram auto-post partially sent lead=${lead.id} source=${lead.sourceId} delivered=${deliveredDestinationKeys.size}/${destinationKeys.size}`
    );
    return;
  }

  if (deliveredDestinationKeys.size === destinationKeys.size && destinationKeys.size > 0) {
    await markLeadAnnounced(lead.id, newDeliveries);
    deliveredDestinationKeysByLeadId.delete(lead.id);
    console.log(
      `Telegram auto-post sent lead=${lead.id} source=${lead.sourceId} score=${lead.score} destinations=${destinationKeys.size}`
    );
  } else if (deliveredBefore > 0) {
    deliveredDestinationKeysByLeadId.set(lead.id, deliveredDestinationKeys);
  }
}

function feedbackActionLabel(action: string): string {
  const labels: Record<string, string> = {
    good: "подходит",
    not_retouch: "не ретушь",
    shooting: "съемка",
    design: "дизайн",
    old: "старое",
    spam: "спам"
  };

  return labels[action] ?? action;
}

function shouldRejectOnFeedback(action: string): boolean {
  return new Set(["not_retouch", "shooting", "design", "old", "spam"]).has(action);
}

function recordFeedback(action: string, leadId: string, callback: NonNullable<TelegramUpdate["callback_query"]>) {
  mkdirSync(dirname(leadFeedbackFile), { recursive: true });
  appendFileSync(
    leadFeedbackFile,
    `${JSON.stringify({
      leadId,
      action,
      label: feedbackActionLabel(action),
      user: userLabel(callback.from),
      userId: callback.from.id,
      chatId: callback.message?.chat.id,
      messageId: callback.message?.message_id,
      createdAt: new Date().toISOString()
    })}\n`
  );
}

function incrementCount(counts: Map<string, number>, key: string) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function sortedCounts(counts: Map<string, number>, limit: number): Array<[string, number]> {
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit);
}

function readFeedbackEvents(): Array<{ leadId: string; action: string; label?: string; createdAt?: string }> {
  if (!existsSync(leadFeedbackFile)) {
    return [];
  }

  return readFileSync(leadFeedbackFile, "utf8")
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        const event = JSON.parse(line) as { leadId?: string; action?: string; label?: string; createdAt?: string };
        return event.leadId && event.action ? [{ leadId: event.leadId, action: event.action, label: event.label, createdAt: event.createdAt }] : [];
      } catch {
        return [];
      }
    });
}

function dedupeFeedbackByLead<T extends { leadId: string }>(events: T[]): T[] {
  const byLeadId = new Map<string, T>();

  for (const event of events) {
    byLeadId.set(event.leadId, event);
  }

  return [...byLeadId.values()];
}

function readLeadMap(): Map<string, Lead> {
  const leadStoreFile = resolve(projectRoot, process.env.LEAD_STORE_FILE ?? "data/leads.json");

  if (!existsSync(leadStoreFile)) {
    return new Map();
  }

  const payload = JSON.parse(readFileSync(leadStoreFile, "utf8")) as { leads?: Lead[] };
  return new Map((payload.leads ?? []).map((lead) => [lead.id, lead]));
}

function productionFeedbackEvidence() {
  const events = dedupeFeedbackByLead(readFeedbackEvents());
  const leads = readLeadMap();
  const positiveActions = new Set(["good"]);
  const negativeActions = new Set(["not_retouch", "shooting", "design", "old", "spam"]);
  const sources = new Set<string>();
  let positive = 0;
  let negative = 0;

  for (const event of events) {
    const lead = leads.get(event.leadId);

    if (lead) {
      sources.add(lead.sourceId);
    }

    if (positiveActions.has(event.action)) {
      positive += 1;
    }

    if (negativeActions.has(event.action)) {
      negative += 1;
    }
  }

  return {
    total: events.length,
    sourceCount: sources.size,
    positive,
    negative,
    goodRate: positive + negative > 0 ? positive / (positive + negative) : undefined,
    minEvents: Math.max(Number(process.env.PRODUCTION_MIN_FEEDBACK_EVENTS ?? 20), 0),
    minSources: Math.max(Number(process.env.PRODUCTION_MIN_FEEDBACK_SOURCES ?? 3), 1),
    minGoodRate: Math.max(Math.min(Number(process.env.PRODUCTION_MIN_FEEDBACK_GOOD_RATE ?? 0.5), 1), 0)
  };
}

function compactTitle(value: string, limit = 80): string {
  return value.length > limit ? `${value.slice(0, limit - 1).trim()}…` : value;
}

async function feedbackReviewQueue(limit = 10) {
  return fetchFeedbackReviewQueue({
    minScore: autoPostMinScore,
    includeDemo,
    maxAgeHours: autoPostMaxAgeHours,
    includeUnknownDates: autoPostIncludeUnknownDates,
    limit,
    excludeSourceIds: currentAutoPostExcludeSourceIds()
  });
}

function feedbackReviewQueueText(queue: Awaited<ReturnType<typeof feedbackReviewQueue>>, limit: number): string {
  const lines = queue.items.map(({ lead, announcedAt }) => {
    const deliveredAt = announcedAt.slice(0, 16).replace("T", " ");
    return `• ${escapeHtml(lead.sourceId)} score=${lead.score} ${deliveredAt} <code>${escapeHtml(lead.id)}</code> ${escapeHtml(compactTitle(lead.title))}`;
  });

  return [
    "<b>Feedback queue</b>",
    `Неоцененных доставленных заявок: <b>${queue.total}</b>; показываю: ${queue.items.length}/${limit}; minScore=${queue.filters.minScore}`,
    "Следующие карточки отправлены только для админской оценки и не меняют announced/status.",
    "",
    lines.length ? lines.join("\n") : "нет"
  ].join("\n");
}

async function sendFeedbackReviewQueue(client: TelegramClient | undefined, chatId: number | string, limit = 10) {
  const queue = await feedbackReviewQueue(limit);
  await client?.sendMessage(chatId, feedbackReviewQueueText(queue, limit));

  for (const { lead } of queue.items) {
    await sendLead(client, chatId, lead, { includeFeedbackControls: true });
  }
}

function formatCountLines(counts: Map<string, number>, limit: number): string {
  const lines = sortedCounts(counts, limit).map(([key, count]) => `• ${count} ${escapeHtml(key)}`);
  return lines.length ? lines.join("\n") : "нет";
}

type FeedbackSourceRecommendation = {
  sourceId: string;
  negativeCount: number;
  total: number;
  rate: number;
};

function feedbackSourceRecommendationItems(
  bySource: Map<string, number>,
  negativeBySource: Map<string, number>,
  limit: number
): FeedbackSourceRecommendation[] {
  return [...negativeBySource.entries()]
    .map(([sourceId, negativeCount]) => {
      const total = bySource.get(sourceId) ?? negativeCount;
      const rate = total > 0 ? negativeCount / total : 0;
      return { sourceId, negativeCount, total, rate };
    })
    .filter((item) => item.negativeCount >= 2 && item.rate >= 0.6)
    .sort((left, right) => right.rate - left.rate || right.negativeCount - left.negativeCount || left.sourceId.localeCompare(right.sourceId))
    .slice(0, limit);
}

function feedbackSourceRecommendations(items: FeedbackSourceRecommendation[]): string {
  const lines = items.map(
      (item) =>
        `• ${escapeHtml(item.sourceId)}: ${item.negativeCount}/${item.total} negative (${Math.round(item.rate * 100)}%) — <code>/disable_source ${escapeHtml(item.sourceId)}</code>`
    );

  return lines.length ? lines.join("\n") : "нет";
}

function feedbackRecommendationKeyboard(items: FeedbackSourceRecommendation[]) {
  const rows = items.slice(0, 5).map((item) => [
    {
      text: `Отключить ${item.sourceId}`,
      callback_data: `src:disable:${item.sourceId}`
    }
  ]);

  return rows.length ? { inline_keyboard: rows } : undefined;
}

async function feedbackSummaryPayload(limit = 10) {
  const events = dedupeFeedbackByLead(readFeedbackEvents());
  const leads = readLeadMap();
  const negativeActions = new Set(["not_retouch", "shooting", "design", "old", "spam"]);
  const byAction = new Map<string, number>();
  const bySource = new Map<string, number>();
  const negativeBySource = new Map<string, number>();
  const negativeBySourceAction = new Map<string, number>();
  const unknownLeadIds = new Set<string>();
  const negativeExamples: string[] = [];

  for (const event of events) {
    const lead = leads.get(event.leadId);
    const sourceId = lead?.sourceId ?? "unknown-source";

    incrementCount(byAction, event.action);
    incrementCount(bySource, sourceId);

    if (!lead) {
      unknownLeadIds.add(event.leadId);
    }

    if (negativeActions.has(event.action)) {
      incrementCount(negativeBySource, sourceId);
      incrementCount(negativeBySourceAction, `${sourceId} / ${event.action}`);

      if (negativeExamples.length < limit) {
        const title = lead?.title ?? event.leadId;
        const score = lead?.score === undefined ? "?" : String(lead.score);
        negativeExamples.push(`• ${escapeHtml(event.action)} ${escapeHtml(sourceId)} score=${escapeHtml(score)} ${escapeHtml(title)}`);
      }
    }
  }
  const recommendations = feedbackSourceRecommendationItems(bySource, negativeBySource, limit);
  const reviewQueue = await feedbackReviewQueue(limit);

  return {
    text: [
      "<b>Feedback summary</b>",
      `Оценок: <b>${events.length}</b>; найдено лидов: ${events.length - unknownLeadIds.size}; unknown: ${unknownLeadIds.size}`,
      `Очередь без оценки: <b>${reviewQueue.total}</b> (<code>/feedback_queue ${limit}</code>)`,
      "",
      "<b>По действиям</b>",
      formatCountLines(byAction, limit),
      "",
      "<b>По источникам</b>",
      formatCountLines(bySource, limit),
      "",
      "<b>Негатив по источникам</b>",
      formatCountLines(negativeBySource, limit),
      "",
      "<b>Негатив источник/причина</b>",
      formatCountLines(negativeBySourceAction, limit),
      "",
      "<b>Кандидаты на отключение</b>",
      feedbackSourceRecommendations(recommendations),
      "",
      "<b>Примеры негатива</b>",
      negativeExamples.length ? negativeExamples.join("\n") : "нет"
    ].join("\n"),
    replyMarkup: feedbackRecommendationKeyboard(recommendations)
  };
}

async function collectForAutoPost(options: {
  label: string;
  collectAll?: boolean;
  sourceIds?: string[];
  excludeSourceIds?: string[];
}): Promise<boolean> {
  if (!autoPostCollect) {
    return true;
  }

  if (runningCollectors.has(options.label)) {
    console.log(`Telegram auto-post ${options.label} collect skipped: previous ${options.label} collect still running`);
    return false;
  }

  runningCollectors.add(options.label);

  try {
    if (options.collectAll) {
      try {
        const excludeSourceIds =
          autoPostDynamicMarketSources && options.label === "full"
            ? uniqueItems([...(options.excludeSourceIds ?? []), ...(await fetchDynamicMarketSourceIds())])
            : options.excludeSourceIds;

        await collectAllSources({ excludeSourceIds });
      } catch (error) {
        console.error(`Telegram auto-post ${options.label} collect-all error`, error);
      }
      return true;
    }

    let sourceIds = options.sourceIds ?? [];

    if (autoPostDynamicMarketSources && options.label === "market") {
      try {
        sourceIds = uniqueItems([...sourceIds, ...(await fetchDynamicMarketSourceIds())]);
      } catch (error) {
        console.error(`Telegram auto-post ${options.label} dynamic source list error`, error);
      }
    }

    if (sourceIds.length > 0) {
      try {
        const sources = await fetchSources();
        const collectableSourceIds = new Set(
          sources.filter((source) => source.enabled && source.collectable).map((source) => source.id)
        );
        const skippedSourceIds = sourceIds.filter((sourceId) => !collectableSourceIds.has(sourceId));
        sourceIds = sourceIds.filter((sourceId) => collectableSourceIds.has(sourceId));

        if (skippedSourceIds.length > 0) {
          console.log(
            `Telegram auto-post ${options.label} collect skipped waiting sources=${skippedSourceIds.join(",")}`
          );
        }
      } catch (error) {
        console.error(`Telegram auto-post ${options.label} source readiness check error`, error);
      }
    }

    await mapWithConcurrency(sourceIds, autoPostSourceConcurrency, async (sourceId) => {
      try {
        await collectSource(sourceId);
      } catch (error) {
        console.error(`Telegram auto-post ${options.label} collect source=${sourceId} error`, error);
      }
    });

    return true;
  } finally {
    runningCollectors.delete(options.label);
  }
}

async function fetchDynamicMarketSourceIds(): Promise<string[]> {
  const reservedSourceIds = new Set([
    "demo-feed",
    ...autoPostFastSourceIds,
    ...autoPostThreadsSourceIds
  ]);
  const marketKinds = new Set(["marketplace", "watchlist", "official_api"]);
  const sources = await fetchSources();

  return sources
    .filter((source) => source.enabled && source.collectable)
    .filter((source) => marketKinds.has(source.kind))
    .filter((source) => !reservedSourceIds.has(source.id))
    .map((source) => source.id);
}

async function sendAvailableLeads(client: TelegramClient | undefined, label: string): Promise<boolean> {
  if (sendCandidatesRunning) {
    console.log(`Telegram auto-post ${label} send skipped: another send pass still running`);
    return true;
  }

  sendCandidatesRunning = true;

  try {
    const leads = await fetchTopLeads(autoPostLimit, {
      includeDemo,
      minScore: autoPostMinScore,
      unannounced: true,
      status: "new",
      maxAgeHours: autoPostMaxAgeHours,
      includeUnknownDates: autoPostIncludeUnknownDates,
      excludeSourceIds: currentAutoPostExcludeSourceIds()
    });

    console.log(`Telegram auto-post ${label} candidates=${leads.length}`);

    for (const lead of leads) {
      await sendLeadToDestinations(client, lead);
    }
  } finally {
    sendCandidatesRunning = false;
  }

  return true;
}

async function sendStatus(client: TelegramClient, chatId: number | string) {
  try {
    const [diagnostics, sources] = await Promise.all([
      fetchAutoPostDiagnostics({
        minScore: autoPostMinScore,
        includeDemo,
        maxAgeHours: autoPostMaxAgeHours,
        includeUnknownDates: autoPostIncludeUnknownDates,
        excludeSourceIds: currentAutoPostExcludeSourceIds(),
        sampleLimit: 3
      }),
      fetchSources()
    ]);

    await client.sendMessage(
      chatId,
      formatBotStatusMessage(diagnostics, sources, {
        autoPostEnabled,
        dryRun,
        targetChatConfigured: Boolean(targetChatId),
        allowedUserCount: allowedUserIds.size,
        fullIntervalSeconds: autoPostIntervalMs / 1000,
        fastIntervalSeconds: autoPostFastIntervalMs / 1000,
        marketIntervalSeconds: autoPostMarketIntervalMs / 1000,
        threadsIntervalSeconds: autoPostThreadsIntervalMs / 1000,
        sendIntervalSeconds: autoPostSendIntervalMs / 1000,
        fastSourceIds: autoPostFastSourceIds,
        marketSourceIds: autoPostMarketSourceIds,
        threadsSourceIds: autoPostThreadsSourceIds,
        staleAfterMinutes: Math.ceil((autoPostIntervalMs * 2) / 60_000)
      })
    );
  } catch (error) {
    await client.sendMessage(
      chatId,
      `Не удалось получить статус API: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

async function sendQueueStatus(client: TelegramClient, chatId: number | string) {
  try {
    const diagnostics = await fetchAutoPostDiagnostics({
      minScore: autoPostMinScore,
      includeDemo,
      maxAgeHours: autoPostMaxAgeHours,
      includeUnknownDates: autoPostIncludeUnknownDates,
      excludeSourceIds: currentAutoPostExcludeSourceIds(),
      sampleLimit: 5
    });

    await client.sendMessage(chatId, formatQueueMessage(diagnostics));
  } catch (error) {
    await client.sendMessage(
      chatId,
      `Не удалось получить очередь отправки: ${escapeHtml(error instanceof Error ? error.message : String(error))}`
    );
  }
}

async function sendProductionReadiness(client: TelegramClient, chatId: number | string) {
  try {
    const [diagnostics, sources, reviewQueue] = await Promise.all([
      fetchAutoPostDiagnostics({
        minScore: autoPostMinScore,
        includeDemo,
        maxAgeHours: autoPostMaxAgeHours,
        includeUnknownDates: autoPostIncludeUnknownDates,
        excludeSourceIds: currentAutoPostExcludeSourceIds(),
        sampleLimit: 3
      }),
      fetchSources(),
      feedbackReviewQueue(0)
    ]);
    const feedback = productionFeedbackEvidence();

    await client.sendMessage(
      chatId,
      formatProductionReadinessMessage(diagnostics, sources, {
        autoPostEnabled,
        dryRun,
        tokenConfigured: Boolean(token),
        destinationCount: autoPostDestinations().length,
        allowedUserCount: allowedUserIds.size,
        feedbackAdminCount: feedbackUserIds.size,
        productionRuntimeMode: process.env.PRODUCTION_RUNTIME_MODE,
        containerDetected: containerDetected(),
        feedback: {
          ...feedback,
          reviewQueueTotal: reviewQueue.total
        }
      })
    );
  } catch (error) {
    await client.sendMessage(
      chatId,
      `Не удалось получить боевой чек: ${escapeHtml(error instanceof Error ? error.message : String(error))}`
    );
  }
}

async function sendSources(client: TelegramClient, chatId: number | string) {
  try {
    const [sources, diagnostics] = await Promise.all([
      fetchSources(),
      fetchAutoPostDiagnostics({
        minScore: autoPostMinScore,
        includeDemo,
        maxAgeHours: autoPostMaxAgeHours,
        includeUnknownDates: autoPostIncludeUnknownDates,
        excludeSourceIds: currentAutoPostExcludeSourceIds(),
        sampleLimit: 3
      }).catch(() => undefined)
    ]);

    await client.sendMessage(chatId, formatSourcesMessage(sources, diagnostics));
  } catch (error) {
    await client.sendMessage(
      chatId,
      `Не удалось получить список источников: ${escapeHtml(error instanceof Error ? error.message : String(error))}`
    );
  }
}

async function sendSourceAdmin(client: TelegramClient, chatId: number | string) {
  try {
    const [sources, disabledSourceIds, diagnostics] = await Promise.all([
      fetchSources(),
      fetchRuntimeDisabledSources(),
      fetchAutoPostDiagnostics({
        minScore: autoPostMinScore,
        includeDemo,
        maxAgeHours: autoPostMaxAgeHours,
        includeUnknownDates: autoPostIncludeUnknownDates,
        excludeSourceIds: currentAutoPostExcludeSourceIds(),
        sampleLimit: 3
      }).catch(() => undefined)
    ]);
    await client.sendMessage(chatId, formatSourceAdminMessage(sources, disabledSourceIds, diagnostics));
  } catch (error) {
    await client.sendMessage(
      chatId,
      `Не удалось получить админский статус источников: ${escapeHtml(error instanceof Error ? error.message : String(error))}`
    );
  }
}

async function sendFatSources(client: TelegramClient, chatId: number | string, filterValue?: string) {
  try {
    const filter = resolveFatSourceFilter(filterValue);

    if (filter.error) {
      await client.sendMessage(chatId, escapeHtml(filter.error));
      return;
    }

    const [sources, diagnostics] = await Promise.all([
      fetchSources(),
      fetchAutoPostDiagnostics({
        minScore: autoPostMinScore,
        includeDemo,
        maxAgeHours: autoPostMaxAgeHours,
        includeUnknownDates: autoPostIncludeUnknownDates,
        excludeSourceIds: currentAutoPostExcludeSourceIds(),
        sampleLimit: 3
      }).catch(() => undefined)
    ]);
    await client.sendMessage(chatId, formatFatSourcesMessage(sources, diagnostics, filter.sourceId));
  } catch (error) {
    await client.sendMessage(
      chatId,
      `Не удалось получить статус жирных источников: ${escapeHtml(error instanceof Error ? error.message : String(error))}`
    );
  }
}

function fatCheckResultLine(result: CollectionResult, sourceTitleById: Map<string, string>): string {
  const item = result.results[0];
  const sourceId = item?.sourceId ?? result.sourceId ?? "unknown";
  const title = escapeHtml(sourceTitleById.get(sourceId) ?? sourceId);

  if (result.skipped) {
    return `${title}: skipped (${escapeHtml(result.reason ?? "unknown")})`;
  }

  if (!item) {
    return `${title}: collected ${result.collected}, imported ${result.imported}, updated ${result.updated}`;
  }

  if (item.error) {
    return `${title}: error ${escapeHtml(item.error)}`;
  }

  return `${title}: collected ${item.collected}, imported ${item.imported}, updated ${item.updated}`;
}

function fatPreviewLines(previews: AutoPostPreview[], sourceTitleById: Map<string, string>): string | undefined {
  const leads = previews.flatMap((preview) => preview.items).slice(0, 8);

  if (leads.length === 0) {
    return undefined;
  }

  return leads
    .map((lead) => {
      const sourceTitle = sourceTitleById.get(lead.sourceId) ?? lead.sourceId;
      const url = lead.url ? `\n${escapeHtml(lead.url)}` : "";
      return `• ${escapeHtml(sourceTitle)} ${lead.score}: ${escapeHtml(truncateText(lead.title, 120))}${url}`;
    })
    .join("\n");
}

function resolveFatSourceFilter(value: string | undefined): { sourceId?: string; error?: string } {
  const normalized = value?.trim().toLowerCase();

  if (!normalized || normalized === "all") {
    return {};
  }

  const sourceId = fatSourceAliases.get(normalized) ?? (fatSourceIds.has(normalized) ? normalized : undefined);

  if (!sourceId) {
    return {
      error:
        "Неизвестный жирный источник. Варианты: all, brave, firecrawl, upwork, fiverr, custom, threads, adzuna, jooble."
    };
  }

  return { sourceId };
}

async function sendFatCheck(client: TelegramClient, chatId: number | string, filterValue?: string) {
  try {
    const filter = resolveFatSourceFilter(filterValue);

    if (filter.error) {
      await client.sendMessage(chatId, escapeHtml(filter.error));
      return;
    }

    const beforeSources = await fetchSources();
    const sourceTitleById = new Map(beforeSources.map((source) => [source.id, source.title]));
    const fatSources = beforeSources
      .filter((source) => fatSourceIds.has(source.id))
      .filter((source) => !filter.sourceId || source.id === filter.sourceId);
    const collectableFatSources = fatSources.filter((source) => source.enabled && source.collectable);
    const waitingFatSources = fatSources.filter((source) => source.enabled && source.configuration?.status === "waiting");
    const collectionResults: CollectionResult[] = [];

    if (collectableFatSources.length > 0) {
      await mapWithConcurrency(
        collectableFatSources.map((source) => source.id),
        Math.min(autoPostSourceConcurrency, 3),
        async (sourceId) => {
          collectionResults.push(await collectSource(sourceId));
        }
      );
    }

    const [afterSources, diagnostics, previews] = await Promise.all([
      fetchSources(),
      fetchAutoPostDiagnostics({
        minScore: autoPostMinScore,
        includeDemo,
        maxAgeHours: autoPostMaxAgeHours,
        includeUnknownDates: autoPostIncludeUnknownDates,
        excludeSourceIds: currentAutoPostExcludeSourceIds(),
        sampleLimit: 3
      }).catch(() => undefined),
      Promise.all(
        collectableFatSources.map((source) =>
          fetchAutoPostPreview({
            minScore: autoPostMinScore,
            includeDemo,
            maxAgeHours: autoPostMaxAgeHours,
            includeUnknownDates: autoPostIncludeUnknownDates,
            excludeSourceIds: currentAutoPostExcludeSourceIds(),
            sourceId: source.id,
            unannounced: true,
            limit: 3
          }).catch(
            (): AutoPostPreview => ({
              filters: {
                status: "new",
                minScore: autoPostMinScore,
                includeDemo,
                includeUnknownDates: autoPostIncludeUnknownDates,
                maxAgeHours: autoPostMaxAgeHours,
                sourceId: source.id,
                unannounced: true
              },
              total: 0,
              sourceCounts: {},
              items: []
            })
          )
        )
      )
    ]);

    const collectionSummary = collectionResults.length
      ? collectionResults.map((result) => fatCheckResultLine(result, sourceTitleById)).join("\n")
      : "Не запущено: нет жирных источников в состоянии collectable.";
    const previewLines = fatPreviewLines(previews, sourceTitleById);

    await client.sendMessage(
      chatId,
      [
        "<b>Проверка жирных источников</b>",
        filter.sourceId ? `Фильтр: ${escapeHtml(sourceTitleById.get(filter.sourceId) ?? filter.sourceId)}` : undefined,
        `Запущено: ${collectableFatSources.length}; waiting: ${waitingFatSources.length}`,
        collectionSummary,
        previewLines ? `\n<b>Неотправленные qualified из жирных</b>\n${previewLines}` : "\nНеотправленных qualified-заявок из жирных источников сейчас нет.",
        "",
        formatFatSourcesMessage(afterSources, diagnostics, filter.sourceId)
      ].join("\n")
    );
  } catch (error) {
    await client.sendMessage(
      chatId,
      `Не удалось проверить жирные источники: ${escapeHtml(error instanceof Error ? error.message : String(error))}`
    );
  }
}

async function sendSourceSetup(client: TelegramClient, chatId: number | string, filterValue?: string) {
  try {
    const filter = resolveFatSourceFilter(filterValue);

    if (filter.error) {
      await client.sendMessage(chatId, escapeHtml(filter.error));
      return;
    }

    await client.sendMessage(chatId, formatWaitingSourcesSetupMessage(await fetchSources(), filter.sourceId));
  } catch (error) {
    await client.sendMessage(
      chatId,
      `Не удалось получить checklist настройки источников: ${escapeHtml(error instanceof Error ? error.message : String(error))}`
    );
  }
}

function monitoredSources(sources: SourceSummary[]): SourceSummary[] {
  return sources.filter((source) => source.enabled && source.kind !== "manual");
}

async function checkSourceHealth(client: TelegramClient | undefined) {
  const sources = monitoredSources(await fetchSources());
  const alerts: Array<{ type: "error" | "recovered"; source: SourceSummary }> = [];

  for (const source of sources) {
    const result = evaluateSourceHealthTransition(sourceHealthById.get(source.id), source.run.status, {
      errorThreshold: sourceHealthErrorThreshold
    });

    sourceHealthById.set(source.id, result.state);

    if (result.type) {
      alerts.push({ type: result.type, source });
    }
  }

  for (const alert of alerts) {
    await sendOperationalMessage(client, formatSourceHealthAlert(alert), "source-health alert");
  }
}

async function runSourceHealthLoop(client: TelegramClient | undefined) {
  if (!sourceHealthAlertsEnabled) {
    return;
  }

  console.log(`Telegram source-health alerts started: interval=${sourceHealthIntervalMs / 1000}s`);
  await sleep(Math.min(sourceHealthIntervalMs, 60_000));

  while (true) {
    try {
      await checkSourceHealth(client);
    } catch (error) {
      console.error("Telegram source-health check error, retrying", error);
    }

    await sleep(sourceHealthIntervalMs);
  }
}

async function autoPostTick(
  client: TelegramClient | undefined,
  options: { label: string; collectAll?: boolean; sourceIds?: string[]; excludeSourceIds?: string[] }
): Promise<boolean> {
  const startedAt = Date.now();
  console.log(`Telegram auto-post ${options.label} tick started`);

  try {
    const collected = await collectForAutoPost(options);

    if (!collected) {
      return false;
    }

    return await sendAvailableLeads(client, options.label);
  } finally {
    console.log(`Telegram auto-post ${options.label} tick finished in ${Math.round((Date.now() - startedAt) / 1000)}s`);
  }
}

async function runAutoPostLoop(
  client: TelegramClient | undefined,
  options: {
    label: string;
    intervalMs: number;
    collectAll?: boolean;
    sourceIds?: string[];
    excludeSourceIds?: string[];
    initialDelayMs?: number;
  }
) {
  if (options.initialDelayMs && options.initialDelayMs > 0) {
    await sleep(options.initialDelayMs);
  }

  while (true) {
    let tickRan = true;

    try {
      tickRan = await autoPostTick(client, options);
    } catch (error) {
      console.error(`Telegram auto-post ${options.label} error, retrying`, error);
    }

    await sleep(tickRan ? options.intervalMs : 5_000);
  }
}

async function runSendOnlyLoop(client: TelegramClient | undefined) {
  await sleep(autoPostSendIntervalMs);

  while (true) {
    try {
      await sendAvailableLeads(client, "send");
    } catch (error) {
      console.error("Telegram auto-post send-only error, retrying", error);
    }

    await sleep(autoPostSendIntervalMs);
  }
}

async function startAutoPostLoop(client: TelegramClient | undefined) {
  if (!autoPostEnabled) {
    return;
  }

  const destinations = autoPostDestinations();

  if (destinations.length === 0 && !dryRun) {
    console.log("BOT_AUTO_POST_ENABLED=true, but no TELEGRAM_TARGET_CHAT_ID or TELEGRAM_ALLOWED_USER_IDS is set.");
    return;
  }

  console.log(
    `Telegram auto-post started: destinations=${dryRun ? "dry-run" : destinations.length}, destinationMasks=${dryRun ? "dry-run" : destinations.map(maskDestination).join(",") || "none"}, fullInterval=${autoPostIntervalMs / 1000}s, fastInterval=${autoPostFastIntervalMs / 1000}s, marketInterval=${autoPostMarketIntervalMs / 1000}s, threadsInterval=${autoPostThreadsIntervalMs / 1000}s, sendInterval=${autoPostSendIntervalMs / 1000}s, sourceConcurrency=${autoPostSourceConcurrency}, fastSources=${autoPostFastSourceIds.join(",") || "off"}, marketSources=${autoPostMarketSourceIds.join(",") || "off"}, dynamicMarketSources=${autoPostDynamicMarketSources}, threadsSources=${autoPostThreadsSourceIds.join(",") || "off"}, minScore=${autoPostMinScore}, limit=${autoPostLimit || "all"}, maxAgeHours=${autoPostMaxAgeHours}, includeUnknownDates=${autoPostIncludeUnknownDates}`
  );

  void runSendOnlyLoop(client);
  void runSourceHealthLoop(client);

  if (autoPostFastSourceIds.length > 0) {
    void runAutoPostLoop(client, {
      label: "fast",
      intervalMs: autoPostFastIntervalMs,
      sourceIds: autoPostFastSourceIds
    });
  }

  if (autoPostMarketSourceIds.length > 0) {
    void runAutoPostLoop(client, {
      label: "market",
      intervalMs: autoPostMarketIntervalMs,
      sourceIds: autoPostMarketSourceIds
    });
  }

  if (autoPostThreadsSourceIds.length > 0) {
    void runAutoPostLoop(client, {
      label: "threads",
      intervalMs: autoPostThreadsIntervalMs,
      sourceIds: autoPostThreadsSourceIds
    });
  }

  void runAutoPostLoop(client, {
    label: "full",
    intervalMs: autoPostIntervalMs,
    collectAll: true,
    excludeSourceIds: uniqueItems([...autoPostFastSourceIds, ...autoPostMarketSourceIds, ...autoPostThreadsSourceIds]),
    initialDelayMs: autoPostFastSourceIds.length > 0 ? 30_000 : 0
  });
}

async function handleMessage(client: TelegramClient, update: TelegramUpdate) {
  const message = update.message;

  if (!message?.text || !message.from) {
    return;
  }

  const parts = message.text.split(/\s+/);
  const chatId = message.chat.id;
  const userId = message.from.id;
  const command = normalizeCommand(parts[0]);

  if (command === "/id") {
    await client.sendMessage(chatId, `Ваш Telegram ID: <code>${userId}</code>`);
    return;
  }

  if (!isAllowed(userId)) {
    await client.sendMessage(
      chatId,
      "Доступ закрыт. Пришлите этот ID администратору: " + `<code>${userId}</code>`
    );
    return;
  }

  if (command === "/start") {
    await client.sendMessage(
      chatId,
      "Доступ открыт. Команды: /latest - свежие заявки, /latest 10 - больше заявок, /status - автопостинг, /prod - боевой чек, /queue - почему не отправляется, /sources - источники, /source_admin - админка источников, /fat_sources или /fat_sources brave - жирные источники, /fat_check или /fat_check brave - проверить жирные источники, /setup_sources или /setup_sources brave - что подключить по ключам/feed, /feedback - админская сводка оценок, /feedback_queue - заявки без оценки, /disable_source и /enable_source - админские команды, /id - ваш Telegram ID."
    );
    return;
  }

  if (command === "/latest") {
    await sendDigest(client, chatId, parseLimit(parts[1]));
    return;
  }

  if (command === "/admin_latest" || command === "/pilot_preview") {
    if (!isFeedbackAdmin(userId)) {
      await client.sendMessage(chatId, "Admin preview доступен только админу.");
      return;
    }

    await sendAdminDigest(client, chatId, parseLimit(parts[1]));
    return;
  }

  if (command === "/status") {
    await sendStatus(client, chatId);
    return;
  }

  if (command === "/prod" || command === "/production") {
    if (!isFeedbackAdmin(userId)) {
      await client.sendMessage(chatId, "Боевой чек доступен только админу.");
      return;
    }

    await sendProductionReadiness(client, chatId);
    return;
  }

  if (command === "/queue" || command === "/why_silent") {
    if (!isFeedbackAdmin(userId)) {
      await client.sendMessage(chatId, "Очередь отправки доступна только админу.");
      return;
    }

    await sendQueueStatus(client, chatId);
    return;
  }

  if (command === "/sources") {
    await sendSources(client, chatId);
    return;
  }

  if (command === "/source_admin" || command === "/disabled_sources") {
    if (!isFeedbackAdmin(userId)) {
      await client.sendMessage(chatId, "Админка источников доступна только админу.");
      return;
    }

    await sendSourceAdmin(client, chatId);
    return;
  }

  if (command === "/fat_sources" || command === "/fat") {
    if (!isFeedbackAdmin(userId)) {
      await client.sendMessage(chatId, "Статус жирных источников доступен только админу.");
      return;
    }

    await sendFatSources(client, chatId, parts[1]);
    return;
  }

  if (command === "/fat_check") {
    if (!isFeedbackAdmin(userId)) {
      await client.sendMessage(chatId, "Проверка жирных источников доступна только админу.");
      return;
    }

    await sendFatCheck(client, chatId, parts[1]);
    return;
  }

  if (command === "/setup_sources" || command === "/waiting_sources") {
    if (!isFeedbackAdmin(userId)) {
      await client.sendMessage(chatId, "Checklist настройки источников доступен только админу.");
      return;
    }

    await sendSourceSetup(client, chatId, parts[1]);
    return;
  }

  if (command === "/feedback") {
    if (!isFeedbackAdmin(userId)) {
      await client.sendMessage(chatId, "Feedback summary доступен только админу.");
      return;
    }

    const summary = await feedbackSummaryPayload(parseLimit(parts[1], 10));
    await client.sendMessage(chatId, summary.text, summary.replyMarkup);
    return;
  }

  if (command === "/feedback_queue" || command === "/review_queue") {
    if (!isFeedbackAdmin(userId)) {
      await client.sendMessage(chatId, "Feedback queue доступна только админу.");
      return;
    }

    await sendFeedbackReviewQueue(client, chatId, parseLimit(parts[1], 10));
    return;
  }

  if (command === "/disable_source" || command === "/enable_source") {
    if (!isFeedbackAdmin(userId)) {
      await client.sendMessage(chatId, "Управление источниками доступно только админу.");
      return;
    }

    const sourceId = parts[1]?.trim();

    if (!sourceId) {
      await client.sendMessage(chatId, `Формат: <code>${command} source-id</code>`);
      return;
    }

    try {
      const result = await setSourceDisabled(sourceId, command === "/disable_source");
      await client.sendMessage(
        chatId,
        [
          command === "/disable_source" ? "Источник выключен." : "Источник включен.",
          `ID: <code>${escapeHtml(result.sourceId)}</code>`,
          `Runtime disabled sources: ${result.items.length}`
        ].join("\n")
      );
    } catch (error) {
      await client.sendMessage(chatId, `Не удалось изменить источник: ${escapeHtml(error instanceof Error ? error.message : String(error))}`);
    }

    return;
  }

  await client.sendMessage(chatId, "Команды: /latest, /admin_latest, /status, /prod, /queue, /sources, /source_admin, /fat_sources, /fat_sources brave, /fat_check, /fat_check brave, /setup_sources, /setup_sources brave, /feedback, /feedback_queue, /disable_source, /enable_source, /id");
}

async function handleCallback(client: TelegramClient, update: TelegramUpdate) {
  const callback = update.callback_query;

  if (!callback?.data) {
    return;
  }

  if (!isAllowed(callback.from.id)) {
    await client.answerCallbackQuery(callback.id, "Доступ закрыт", true);
    return;
  }

  const [action, leadId] = callback.data.split(":");

  if (!leadId) {
    await client.answerCallbackQuery(callback.id, "Неизвестное действие");
    return;
  }

  if (action === "fb") {
    const [, feedbackAction, feedbackLeadId] = callback.data.split(":");

    if (!feedbackAction || !feedbackLeadId) {
      await client.answerCallbackQuery(callback.id, "Неизвестная оценка");
      return;
    }

    if (!isFeedbackAdmin(callback.from.id)) {
      await client.answerCallbackQuery(callback.id, "Оценка доступна только админу", true);
      return;
    }

    recordFeedback(feedbackAction, feedbackLeadId, callback);

    if (shouldRejectOnFeedback(feedbackAction)) {
      await updateLeadStatus(feedbackLeadId, "rejected");
    }

    await client.answerCallbackQuery(callback.id, `Оценка записана: ${feedbackActionLabel(feedbackAction)}`);
    return;
  }

  if (action === "src") {
    const [, sourceAction, sourceId] = callback.data.split(":");

    if (!sourceAction || !sourceId) {
      await client.answerCallbackQuery(callback.id, "Неизвестное действие источника");
      return;
    }

    if (!isFeedbackAdmin(callback.from.id)) {
      await client.answerCallbackQuery(callback.id, "Управление источниками доступно только админу", true);
      return;
    }

    if (sourceAction !== "disable" && sourceAction !== "enable") {
      await client.answerCallbackQuery(callback.id, "Неизвестное действие источника");
      return;
    }

    try {
      const result = await setSourceDisabled(sourceId, sourceAction === "disable");
      await client.answerCallbackQuery(callback.id, sourceAction === "disable" ? "Источник отключен" : "Источник включен");
      await client.sendMessage(
        callback.message?.chat.id ?? callback.from.id,
        [
          sourceAction === "disable" ? "Источник выключен." : "Источник включен.",
          `ID: <code>${escapeHtml(result.sourceId)}</code>`,
          `Runtime disabled sources: ${result.items.length}`
        ].join("\n")
      );
    } catch (error) {
      await client.answerCallbackQuery(callback.id, "Не удалось изменить источник", true);
      await client.sendMessage(
        callback.message?.chat.id ?? callback.from.id,
        `Не удалось изменить источник: ${escapeHtml(error instanceof Error ? error.message : String(error))}`
      );
    }

    return;
  }

  if (action === "claim") {
    const updated = await claimLead(leadId, userLabel(callback.from));
    await client.answerCallbackQuery(callback.id, "Заявка закреплена за вами");
    await client.sendMessage(
      callback.from.id,
      [`Забрали заявку: <b>${updated.title}</b>`, updated.url ? `Источник: ${updated.url}` : undefined]
        .filter(Boolean)
        .join("\n")
    );
    return;
  }

  if (action === "link") {
    const lead = await fetchLead(leadId);
    await client.answerCallbackQuery(callback.id, lead?.url ? "Ссылка отправлена в личку" : "Ссылка не найдена");

    if (lead?.url) {
      await client.sendMessage(callback.from.id, `Источник: ${lead.url}`);
    }
    return;
  }

  if (action === "reject") {
    await updateLeadStatus(leadId, "rejected");
    await client.answerCallbackQuery(callback.id, "Отмечено как не подходит");

    if (callback.message?.chat.type === "private") {
      await client.deleteMessage(callback.message.chat.id, callback.message.message_id);
    }

    return;
  }

  if (action === "hide") {
    if (callback.message?.chat.type === "private") {
      await client.deleteMessage(callback.message.chat.id, callback.message.message_id);
      await client.answerCallbackQuery(callback.id, "Скрыто");
      return;
    }

    await client.answerCallbackQuery(callback.id, "В канале скрытие пока не персональное");
  }
}

async function poll(client: TelegramClient) {
  let offset: number | undefined;
  console.log("Telegram bot polling started");

  while (true) {
    let updates: TelegramUpdate[];

    try {
      updates = await client.getUpdates(offset);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      if (message.includes("Conflict: terminated by other getUpdates request")) {
        console.error(
          `Telegram polling paused: another bot instance is already receiving updates; retrying in ${pollingConflictBackoffMs / 1000}s.`
        );
        await sleep(pollingConflictBackoffMs);
        continue;
      }

      console.error("Telegram polling error, retrying", error);
      await new Promise((resolve) => setTimeout(resolve, 2500));
      continue;
    }

    for (const update of updates) {
      offset = update.update_id + 1;

      try {
        await handleMessage(client, update);
        await handleCallback(client, update);
      } catch (error) {
        console.error("Telegram update handling error", error);
      }
    }
  }
}

async function main() {
  const mode = process.argv[2] ?? "poll";
  const client = token ? new TelegramClient(token) : undefined;

  if (mode === "send-test") {
    const destination = sendTestDestination();

    if (!destination) {
      throw new Error("No Telegram destination is configured. Set TELEGRAM_TARGET_CHAT_ID or TELEGRAM_ALLOWED_USER_IDS.");
    }

    await sendDigest(client, destination, 5);
    return;
  }

  if (mode === "smoke-test") {
    await sendFeedbackSmokeTest(client);
    return;
  }

  if (!token && !canRunWithoutTelegramToken(process.env)) {
    console.log("TELEGRAM_BOT_TOKEN is not set. Run npm run bot:send-test or npm run bot:smoke-test for dry-run output.");
    return;
  }

  if (!acquireBotLock()) {
    return;
  }

  installBotLockReleaseHandlers();
  writeBotRuntimeMetadata();

  const pollingClient = token ? new TelegramClient(token) : undefined;
  void startAutoPostLoop(pollingClient);

  if (!pollingEnabled || !pollingClient) {
    console.log("Telegram polling disabled; runtime is alive for auto-post or verification.");
    await new Promise(() => undefined);
    return;
  }

  await poll(pollingClient);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
