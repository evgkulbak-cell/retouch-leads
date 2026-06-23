import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildFeedbackReviewQueue } from "../core/feedbackReviewQueue.js";
import type { Lead } from "../types.js";

type FeedbackEvent = {
  leadId?: string;
  action?: string;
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
const feedbackActions = ["good", "not_retouch", "shooting", "design", "old", "spam"];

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

function readLeads(): Lead[] {
  if (!existsSync(leadStoreFile)) {
    return [];
  }

  const payload = JSON.parse(readFileSync(leadStoreFile, "utf8")) as LeadStorePayload;
  return payload.leads ?? [];
}

function sourceIdSet(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  );
}

function compact(value: string | undefined, limit: number): string {
  const normalized = (value ?? "").replace(/\s+/g, " ").trim();

  if (!normalized) {
    return "none";
  }

  return normalized.length > limit ? `${normalized.slice(0, limit - 1).trim()}...` : normalized;
}

function main() {
  const limit = Math.max(Math.min(Number(argValue("limit") ?? 20), 50), 1);
  const minScore = Math.max(Math.min(Number(argValue("review-min-score") ?? process.env.BOT_AUTO_POST_MIN_SCORE ?? 35), 100), 0);
  const maxBodyChars = Math.max(Math.min(Number(argValue("max-body-chars") ?? 240), 1_000), 40);
  const reviewNowMs = Date.parse(argValue("review-now") ?? "");
  const events = dedupeFeedbackByLead(readFeedback());
  const queue = buildFeedbackReviewQueue(readLeads(), events, {
    limit,
    minScore,
    includeDemo: process.env.BOT_INCLUDE_DEMO === "true",
    includeUnknownDates: process.env.BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES === "true",
    maxAgeHours: Math.max(Number(process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1),
    excludedSourceIds: sourceIdSet(process.env.BOT_AUTO_POST_EXCLUDE_SOURCE_IDS),
    nowMs: Number.isFinite(reviewNowMs) ? reviewNowMs : undefined
  });

  console.log(`feedbackReviewPack pending=${queue.total} showing=${queue.items.length} minScore=${minScore}`);
  console.log(`files feedback=${feedbackFile} leads=${leadStoreFile}`);

  if (queue.items.length === 0) {
    console.log("none");
    return;
  }

  console.log(`batchGood: npm run feedback:record -- --lead-id ${queue.items.map(({ lead }) => lead.id).join(",")} --action good`);
  console.log("batchGoodNote: use only after reviewing every shown lead; use per-lead commands below for mixed actions");

  queue.items.forEach(({ lead, announcedAt }, index) => {
    console.log("");
    console.log(`${index + 1}. ${lead.id} source=${lead.sourceId} score=${lead.score} announcedAt=${announcedAt}`);
    console.log(`title: ${compact(lead.title, 140)}`);
    console.log(`url: ${lead.url ?? "none"}`);
    console.log(`budget: ${lead.budget ?? "none"}`);
    console.log(`postedAt: ${lead.postedAt}`);
    console.log(`body: ${compact(lead.body, maxBodyChars)}`);
    console.log(`scoreReasons: ${lead.scoreReasons.length ? lead.scoreReasons.join("; ") : "none"}`);
    console.log("commands:");

    for (const action of feedbackActions) {
      console.log(`  ${action}: npm run feedback:record -- --lead-id ${lead.id} --action ${action}`);
    }
  });
}

main();
