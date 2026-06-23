import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildFeedbackReviewQueue } from "../core/feedbackReviewQueue.js";
import type { Lead } from "../types.js";

type FeedbackEvent = {
  leadId?: string;
  action?: string;
  label?: string;
  createdAt?: string;
};

type LeadStorePayload = {
  leads?: Lead[];
};

const projectRoot = process.env.INIT_CWD ?? process.cwd();
const inheritedEnv = { ...process.env };

for (const envFile of [resolve(projectRoot, ".env"), resolve(projectRoot, ".env.local")]) {
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
}

Object.assign(process.env, inheritedEnv);

const feedbackFile = resolve(projectRoot, process.env.LEAD_FEEDBACK_FILE ?? "data/lead-feedback.jsonl");
const leadStoreFile = resolve(projectRoot, process.env.LEAD_STORE_FILE ?? "data/leads.json");
const positiveActions = new Set(["good"]);
const negativeActions = new Set(["not_retouch", "shooting", "design", "old", "spam"]);

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const direct = process.argv.find((arg) => arg.startsWith(prefix));

  if (direct) {
    return direct.slice(prefix.length).trim() || undefined;
  }

  const index = process.argv.indexOf(`--${name}`);
  const next = index >= 0 ? process.argv[index + 1] : undefined;
  return next && !next.startsWith("--") ? next.trim() || undefined : undefined;
}

function readFeedback(): FeedbackEvent[] {
  if (!existsSync(feedbackFile)) {
    return [];
  }

  return readFileSync(feedbackFile, "utf8")
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as FeedbackEvent];
      } catch {
        return [];
      }
    })
    .filter((event) => event.leadId && event.action);
}

function dedupeFeedbackByLead(events: FeedbackEvent[]): FeedbackEvent[] {
  const byLeadId = new Map<string, FeedbackEvent>();

  for (const event of events) {
    if (event.leadId) {
      byLeadId.set(event.leadId, event);
    }
  }

  return [...byLeadId.values()];
}

function readLeadMap(): Map<string, Lead> {
  if (!existsSync(leadStoreFile)) {
    return new Map();
  }

  const payload = JSON.parse(readFileSync(leadStoreFile, "utf8")) as LeadStorePayload;
  return new Map((payload.leads ?? []).map((lead) => [lead.id, lead]));
}

function increment(map: Map<string, number>, key: string, amount = 1) {
  map.set(key, (map.get(key) ?? 0) + amount);
}

function truncate(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1).trim()}…` : value;
}

function sortEntries(map: Map<string, number>): Array<[string, number]> {
  return [...map.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
}

function printMap(title: string, map: Map<string, number>, limit: number) {
  console.log(title);

  const entries = sortEntries(map).slice(0, limit);

  if (entries.length === 0) {
    console.log("  none");
    return;
  }

  for (const [key, count] of entries) {
    console.log(`  ${count} ${key}`);
  }
}

function printSourceRecommendations(bySource: Map<string, number>, negativesBySource: Map<string, number>, limit: number) {
  console.log("disableRecommendations");

  const candidates = [...negativesBySource.entries()]
    .map(([sourceId, negativeCount]) => {
      const total = bySource.get(sourceId) ?? negativeCount;
      const rate = total > 0 ? negativeCount / total : 0;
      return { sourceId, negativeCount, total, rate };
    })
    .filter((item) => item.negativeCount >= 2 && item.rate >= 0.6)
    .sort((left, right) => right.rate - left.rate || right.negativeCount - left.negativeCount || left.sourceId.localeCompare(right.sourceId))
    .slice(0, limit);

  if (candidates.length === 0) {
    console.log("  none");
    return;
  }

  for (const item of candidates) {
    console.log(
      `  ${item.sourceId} negative=${item.negativeCount}/${item.total} rate=${Math.round(item.rate * 100)}% command="/disable_source ${item.sourceId}"`
    );
  }
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function printProductionGate(options: {
  events: FeedbackEvent[];
  byAction: Map<string, number>;
  bySource: Map<string, number>;
  unknownLeadIds: Set<string>;
}) {
  const minEvents = Math.max(Number(argValue("min-events") ?? process.env.PRODUCTION_MIN_FEEDBACK_EVENTS ?? 20), 0);
  const minSources = Math.max(Number(argValue("min-sources") ?? process.env.PRODUCTION_MIN_FEEDBACK_SOURCES ?? 3), 1);
  const minGoodRate = Math.max(Math.min(Number(argValue("min-good-rate") ?? process.env.PRODUCTION_MIN_FEEDBACK_GOOD_RATE ?? 0.5), 1), 0);
  const positive = [...positiveActions].reduce((sum, action) => sum + (options.byAction.get(action) ?? 0), 0);
  const negative = [...negativeActions].reduce((sum, action) => sum + (options.byAction.get(action) ?? 0), 0);
  const judged = positive + negative;
  const goodRate = judged > 0 ? positive / judged : 0;
  const sourceCount = [...options.bySource.keys()].filter((sourceId) => sourceId !== "unknown-source").length;
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (options.events.length < minEvents) {
    blockers.push(`feedback events ${options.events.length}/${minEvents}`);
  }

  if (options.events.length >= minEvents && sourceCount < minSources) {
    blockers.push(`feedback source coverage ${sourceCount}/${minSources}`);
  } else if (sourceCount < minSources) {
    warnings.push(`feedback source coverage ${sourceCount}/${minSources}; enforced after min-events`);
  }

  if (judged > 0 && goodRate < minGoodRate) {
    blockers.push(`good feedback rate ${percent(goodRate)}/${percent(minGoodRate)}`);
  }

  if (options.unknownLeadIds.size > 0) {
    warnings.push(`unknown lead ids ${options.unknownLeadIds.size}`);
  }

  console.log("productionFeedbackGate");
  console.log(
    `  status=${blockers.length === 0 ? "ready" : "not_ready"} events=${options.events.length}/${minEvents} sources=${sourceCount}/${minSources} positive=${positive} negative=${negative} judged=${judged} goodRate=${judged > 0 ? percent(goodRate) : "n/a"}`
  );
  console.log(`  blockers=${blockers.length ? blockers.join("; ") : "none"}`);
  console.log(`  warnings=${warnings.length ? warnings.join("; ") : "none"}`);
}

function sourceIdSet(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  );
}

function printFeedbackReviewQueue(leadMap: Map<string, Lead>, events: FeedbackEvent[]) {
  const reviewLimit = Math.max(Math.min(Number(argValue("review-limit") ?? 10), 50), 0);
  const minScore = Math.max(Math.min(Number(argValue("review-min-score") ?? process.env.BOT_AUTO_POST_MIN_SCORE ?? 35), 100), 0);
  const reviewNowMs = Date.parse(argValue("review-now") ?? "");
  const queue = buildFeedbackReviewQueue([...leadMap.values()], events, {
    limit: reviewLimit,
    minScore,
    includeDemo: process.env.BOT_INCLUDE_DEMO === "true",
    includeUnknownDates: process.env.BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES === "true",
    maxAgeHours: Math.max(Number(process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1),
    excludedSourceIds: sourceIdSet(process.env.BOT_AUTO_POST_EXCLUDE_SOURCE_IDS),
    nowMs: Number.isFinite(reviewNowMs) ? reviewNowMs : undefined
  });

  console.log(`feedbackReviewQueue pending=${queue.total} showing=${queue.items.length} minScore=${minScore}`);

  if (queue.items.length === 0) {
    console.log("  none");
    return;
  }

  for (const { lead, announcedAt } of queue.items) {
    console.log(
      `  ${lead.id} source=${lead.sourceId} score=${lead.score} announcedAt=${announcedAt} ${truncate(lead.title, 90)}${lead.url ? ` ${lead.url}` : ""}`
    );
  }
}

function main() {
  const limit = Math.max(Math.min(Number(argValue("limit") ?? 20), 100), 1);
  const production = process.argv.includes("--production");
  const events = dedupeFeedbackByLead(readFeedback());
  const leadMap = readLeadMap();
  const byAction = new Map<string, number>();
  const bySource = new Map<string, number>();
  const negativesBySource = new Map<string, number>();
  const negativesBySourceAction = new Map<string, number>();
  const unknownLeadIds = new Set<string>();
  const negativeExamples: Array<{ event: FeedbackEvent; lead?: Lead }> = [];

  for (const event of events) {
    const action = event.action ?? "unknown";
    const lead = event.leadId ? leadMap.get(event.leadId) : undefined;
    const sourceId = lead?.sourceId ?? "unknown-source";

    increment(byAction, action);
    increment(bySource, sourceId);

    if (!lead && event.leadId) {
      unknownLeadIds.add(event.leadId);
    }

    if (negativeActions.has(action)) {
      increment(negativesBySource, sourceId);
      increment(negativesBySourceAction, `${sourceId} / ${action}`);

      if (negativeExamples.length < limit) {
        negativeExamples.push({ event, lead });
      }
    }
  }

  console.log(`feedbackSummary events=${events.length} matchedLeads=${events.length - unknownLeadIds.size} unknownLeads=${unknownLeadIds.size}`);
  console.log(`files feedback=${feedbackFile} leads=${leadStoreFile}`);
  printMap("byAction", byAction, limit);
  printMap("bySource", bySource, limit);
  printMap("negativeBySource", negativesBySource, limit);
  printMap("negativeBySourceAction", negativesBySourceAction, limit);
  printSourceRecommendations(bySource, negativesBySource, limit);
  printFeedbackReviewQueue(leadMap, events);

  if (production) {
    printProductionGate({ events, byAction, bySource, unknownLeadIds });
  }

  console.log("negativeExamples");

  if (negativeExamples.length === 0) {
    console.log("  none");
    return;
  }

  for (const { event, lead } of negativeExamples) {
    const title = lead ? truncate(lead.title, 90) : event.leadId ?? "unknown lead";
    const source = lead?.sourceId ?? "unknown-source";
    const score = lead?.score === undefined ? "?" : String(lead.score);
    console.log(`  ${event.action} source=${source} score=${score} ${title}${lead?.url ? ` ${lead.url}` : ""}`);
  }
}

main();
