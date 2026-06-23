import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import cors from "@fastify/cors";
import Fastify from "fastify";
import { z } from "zod";
import {
  activeConnectors,
  getConnector,
  getSourceSummaries,
  isConnectorCollectable,
  startupConnectors
} from "./connectors/registry.js";
import type { LeadConnector } from "./connectors/types.js";
import { buildAutoPostDiagnostics, buildAutoPostPreview, isAutoPostQualifiedLead } from "./core/autopost.js";
import { normalizeEmailIngestPayload } from "./core/emailIngest.js";
import { buildFeedbackReviewQueue, type FeedbackReviewEvent } from "./core/feedbackReviewQueue.js";
import { buildIngestValidation } from "./core/ingestValidation.js";
import { normalizeWebhookIngestPayload } from "./core/webhookIngest.js";
import { LeadStore } from "./storage/leadStore.js";
import { SourceRunStore } from "./storage/sourceRunStore.js";
import { readRuntimeDisabledSourceIds, setRuntimeSourceDisabled } from "./storage/disabledSourceStore.js";
import type { Lead, LeadFilters, LeadLanguage, LeadStatus, RawLead, SourceRunSummary } from "./types.js";

const defaultProjectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const inheritedEnv = { ...process.env };

for (const envFile of [resolve(defaultProjectRoot, ".env"), resolve(defaultProjectRoot, ".env.local")]) {
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
}

Object.assign(process.env, inheritedEnv);

const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4310);
const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";
const projectRoot = process.env.INIT_CWD ?? defaultProjectRoot;
const leadStoreFile = resolve(projectRoot, process.env.LEAD_STORE_FILE ?? "data/leads.json");
const leadFeedbackFile = resolve(projectRoot, process.env.LEAD_FEEDBACK_FILE ?? "data/lead-feedback.jsonl");
const sourceRunStoreFile = resolve(projectRoot, process.env.SOURCE_RUN_STORE_FILE ?? "data/source-runs.json");
const collectConcurrency = Math.max(Math.min(Number(process.env.COLLECT_CONCURRENCY ?? 6), 12), 1);
const autoPostReservationMs = Math.max(Number(process.env.BOT_AUTO_POST_RESERVATION_SECONDS ?? 10), 5) * 1000;

const statusSchema = z.enum(["new", "triaged", "claimed", "rejected", "archived"]);
const languageSchema = z.enum(["ru", "en", "mixed", "unknown"]);

const manualImportSchema = z.object({
  title: z.string().min(3),
  body: z.string().min(5),
  url: z.string().url().optional(),
  author: z.string().optional(),
  budget: z.string().optional(),
  deadline: z.string().optional(),
  sourceId: z.string().default("manual-social-import"),
  externalId: z.string().optional(),
  postedAt: z.string().datetime().optional(),
  languageHint: languageSchema.optional()
});

const ingestLeadSchema = z.object({
  title: z.string().min(3),
  body: z.string().optional(),
  description: z.string().optional(),
  url: z.string().url().optional(),
  author: z.string().optional(),
  budget: z.string().optional(),
  deadline: z.string().optional(),
  sourceId: z.string().min(1).default("external-webhook-ingest"),
  externalId: z.string().optional(),
  postedAt: z.string().optional(),
  receivedAt: z.string().optional(),
  languageHint: languageSchema.optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional()
});

const ingestPayloadSchema = z.union([
  ingestLeadSchema,
  z.object({
    items: z.array(ingestLeadSchema).min(1).max(100)
  })
]);

const emailLeadSchema = z.object({
  subject: z.string().min(3),
  text: z.string().optional(),
  html: z.string().optional(),
  from: z.string().optional(),
  date: z.string().optional(),
  receivedAt: z.string().optional(),
  messageId: z.string().optional(),
  url: z.string().url().optional(),
  provider: z.string().optional(),
  sourceId: z.string().min(1).optional(),
  languageHint: languageSchema.optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional()
});

const emailIngestPayloadSchema = z.union([
  emailLeadSchema,
  z.object({
    items: z.array(emailLeadSchema).min(1).max(100)
  })
]);

const ingestValidationSchema = z.object({
  type: z.enum(["webhook", "email"]).default("webhook"),
  payload: z.unknown(),
  minScore: z.number().optional(),
  includeUnknownDates: z.boolean().optional(),
  maxAgeHours: z.number().optional()
});

const announcementDeliverySchema = z.object({
  channel: z.literal("telegram"),
  destinationKey: z.string().min(1).max(128),
  destinationLabel: z.string().min(1).max(64),
  messageId: z.string().min(1).max(64).optional(),
  deliveredAt: z.string().datetime()
});

const announcementBodySchema = z
  .object({
    deliveries: z.array(announcementDeliverySchema).max(20).optional()
  })
  .optional();

const collectAllSchema = z
  .object({
    excludeSourceIds: z.array(z.string().min(1)).optional()
  })
  .optional();
const disabledSourceSchema = z.object({
  sourceId: z.string().min(1),
  disabled: z.boolean()
});

function boolQuery(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) {
    return fallback;
  }

  return value === "true";
}

function sourceCounts(items: Array<{ sourceId: string }>): Record<string, number> {
  return items.reduce<Record<string, number>>((counts, item) => {
    counts[item.sourceId] = (counts[item.sourceId] ?? 0) + 1;
    return counts;
  }, {});
}

function stringHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function isAuthorizedIngest(headers: Record<string, string | string[] | undefined>): boolean {
  const expected = process.env.INGEST_WEBHOOK_TOKEN?.trim();

  if (!expected) {
    return true;
  }

  const directToken = stringHeader(headers["x-retouch-ingest-token"])?.trim();
  const authorization = stringHeader(headers.authorization)?.trim();
  const bearerToken = authorization?.toLowerCase().startsWith("bearer ")
    ? authorization.slice("bearer ".length).trim()
    : undefined;

  return directToken === expected || bearerToken === expected;
}

function updateSourceRunsFromUpsert(
  rawLeads: RawLead[],
  createdItems: Array<{ sourceId: string }>,
  updatedItems: Array<{ sourceId: string }>,
  durationMs: number
) {
  const checkedAt = new Date().toISOString();
  const collectedBySource = sourceCounts(rawLeads);
  const createdBySource = sourceCounts(createdItems);
  const updatedBySource = sourceCounts(updatedItems);

  for (const sourceId of Object.keys(collectedBySource)) {
    setSourceRun(sourceId, {
      status: "ok",
      lastCheckedAt: checkedAt,
      lastSuccessAt: checkedAt,
      lastCollected: collectedBySource[sourceId] ?? 0,
      lastImported: createdBySource[sourceId] ?? 0,
      lastUpdated: updatedBySource[sourceId] ?? 0,
      lastDurationMs: durationMs
    });
  }
}

function autoPostDiagnostics(query: Record<string, string | undefined>) {
  const minScore = Number(query.minScore ?? 35);
  const includeDemo = boolQuery(query.includeDemo, false);
  const includeUnknownDates = boolQuery(query.includeUnknownDates, false);
  const maxAgeHours = Math.max(Number(query.maxAgeHours ?? 72), 1);
  const sampleLimit = Math.max(Math.min(Number(query.sampleLimit ?? 5), 20), 0);
  const excludedSourceIds = sourceIdSet(query.excludeSourceIds, process.env.BOT_AUTO_POST_EXCLUDE_SOURCE_IDS);
  const unannounced = store.list({ unannounced: true, minScore: 0 });
  const inventoryLeads = store.list({ minScore: 0 });

  return buildAutoPostDiagnostics(unannounced, {
    minScore,
    includeDemo,
    includeUnknownDates,
    maxAgeHours,
    sampleLimit,
    inventoryLeads,
    excludedSourceIds
  });
}

function readFeedbackReviewEvents(): FeedbackReviewEvent[] {
  if (!existsSync(leadFeedbackFile)) {
    return [];
  }

  return readFileSync(leadFeedbackFile, "utf8")
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        const event = JSON.parse(line) as FeedbackReviewEvent;
        return event.leadId && event.action ? [event] : [];
      } catch {
        return [];
      }
    });
}

function feedbackReviewQueue(query: Record<string, string | undefined>) {
  const limit = Math.max(Math.min(Number(query.limit ?? 10), 50), 0);
  const minScore = Number(query.minScore ?? process.env.BOT_AUTO_POST_MIN_SCORE ?? 35);
  const includeDemo = boolQuery(query.includeDemo, false);
  const includeUnknownDates = boolQuery(query.includeUnknownDates, false);
  const maxAgeHours = Math.max(Number(query.maxAgeHours ?? process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1);
  const excludedSourceIds = sourceIdSet(query.excludeSourceIds, process.env.BOT_AUTO_POST_EXCLUDE_SOURCE_IDS);
  const queue = buildFeedbackReviewQueue(store.list({ minScore: 0 }), readFeedbackReviewEvents(), {
    limit,
    minScore,
    includeDemo,
    includeUnknownDates,
    maxAgeHours,
    excludedSourceIds
  });

  return {
    filters: {
      limit,
      minScore,
      includeDemo,
      includeUnknownDates,
      maxAgeHours
    },
    total: queue.total,
    items: queue.items
  };
}

function autoPostLeadPredicate(query: Record<string, string | undefined>, nowMs: number): (lead: Lead) => boolean {
  const includeDemo = boolQuery(query.includeDemo, false);
  const includeUnknownDates = boolQuery(query.includeUnknownDates, false);
  const maxAgeHours = Math.max(Number(query.maxAgeHours ?? process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1);
  const excludedSourceIds = sourceIdSet(query.excludeSourceIds, process.env.BOT_AUTO_POST_EXCLUDE_SOURCE_IDS);
  const newestAllowedAt = nowMs - maxAgeHours * 60 * 60 * 1000;

  return (lead) => {
    if (!includeDemo && lead.sourceId === "demo-feed") {
      return false;
    }

    if (excludedSourceIds.has(lead.sourceId)) {
      return false;
    }

    if (!includeUnknownDates && lead.metadata?.postedAtKnown === false) {
      return false;
    }

    const postedAt = Date.parse(lead.postedAt);
    return Number.isFinite(postedAt) && postedAt >= newestAllowedAt && isAutoPostQualifiedLead(lead);
  };
}

function sourceIdSet(...values: Array<string | undefined>): Set<string> {
  return new Set(
    values.flatMap((value) =>
      (value ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

const store = new LeadStore(leadStoreFile);
const sourceRunStore = new SourceRunStore(sourceRunStoreFile);
const app = Fastify({ logger: true });
const sourceRuns = sourceRunStore.getAll();
const runningCollectionKeys = new Set<string>();

function setSourceRun(sourceId: string, run: SourceRunSummary) {
  sourceRuns.set(sourceId, run);
  sourceRunStore.set(sourceId, run);
}

await app.register(cors, {
  origin: webOrigin,
  methods: ["GET", "POST", "PATCH", "OPTIONS"]
});

type ConnectorCollectionResult = {
  sourceId: string;
  collected: RawLead[];
  durationMs: number;
  finishedAt: string;
  error?: string;
};

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const currentIndex = index;
      index += 1;
      results[currentIndex] = await mapper(items[currentIndex]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

async function collectConnector(connector: LeadConnector): Promise<ConnectorCollectionResult> {
  const startedAt = Date.now();
  const sourceId = connector.source.id;

  try {
    const collected = await connector.collect();
    return {
      sourceId,
      collected,
      durationMs: Date.now() - startedAt,
      finishedAt: new Date().toISOString()
    };
  } catch (error) {
    return {
      sourceId,
      collected: [],
      durationMs: Date.now() - startedAt,
      finishedAt: new Date().toISOString(),
      error: error instanceof Error ? error.message : "unknown_error"
    };
  }
}

async function collectFromConnectors(connectors = activeConnectors) {
  const results: Array<{
    sourceId: string;
    collected: number;
    imported: number;
    updated: number;
    durationMs: number;
    error?: string;
  }> = [];
  const items = [];
  let collectedCount = 0;
  let importedCount = 0;
  let updatedCount = 0;
  const collectedBatches = await mapWithConcurrency(connectors, collectConcurrency, collectConnector);

  for (const batch of collectedBatches) {
    const sourceId = batch.sourceId;

    if (!batch.error) {
      const upserted = store.upsertRawDetailed(batch.collected);
      collectedCount += batch.collected.length;
      importedCount += upserted.created;
      updatedCount += upserted.updated;
      items.push(...upserted.items);
      setSourceRun(sourceId, {
        status: "ok",
        lastCheckedAt: batch.finishedAt,
        lastSuccessAt: batch.finishedAt,
        lastCollected: batch.collected.length,
        lastImported: upserted.created,
        lastUpdated: upserted.updated,
        lastDurationMs: batch.durationMs
      });
      results.push({
        sourceId,
        collected: batch.collected.length,
        imported: upserted.created,
        updated: upserted.updated,
        durationMs: batch.durationMs
      });
    } else {
      setSourceRun(sourceId, {
        status: "error",
        lastCheckedAt: batch.finishedAt,
        lastCollected: 0,
        lastImported: 0,
        lastUpdated: 0,
        lastDurationMs: batch.durationMs,
        lastError: batch.error
      });
      results.push({
        sourceId,
        collected: 0,
        imported: 0,
        updated: 0,
        durationMs: batch.durationMs,
        error: batch.error
      });
    }
  }

  return {
    collected: collectedCount,
    imported: importedCount,
    updated: updatedCount,
    results,
    items
  };
}

async function collectFromConnectorsOnce(key: string, connectors = activeConnectors) {
  if (runningCollectionKeys.has(key)) {
    return {
      collected: 0,
      imported: 0,
      updated: 0,
      skipped: true,
      reason: "collection_already_running",
      results: [],
      items: []
    };
  }

  runningCollectionKeys.add(key);

  try {
    return await collectFromConnectors(connectors);
  } finally {
    runningCollectionKeys.delete(key);
  }
}

function connectorLockKey(prefix: string, connectors: LeadConnector[]) {
  return `${prefix}:${connectors
    .map((connector) => connector.source.id)
    .sort()
    .join(",")}`;
}

app.get("/health", async () => ({
  ok: true,
  service: "retouch-leads-api",
  time: new Date().toISOString()
}));

app.get("/sources", async () => ({
  items: getSourceSummaries(store, sourceRuns)
}));

app.get("/admin/sources/disabled", async () => ({
  items: [...readRuntimeDisabledSourceIds()].sort()
}));

app.post("/admin/sources/disabled", async (request, reply) => {
  const parsed = disabledSourceSchema.safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: "invalid_payload", details: parsed.error.flatten() });
  }

  const connector = getConnector(parsed.data.sourceId);

  if (!connector) {
    return reply.status(404).send({ error: "source_not_found" });
  }

  const items = setRuntimeSourceDisabled(parsed.data.sourceId, parsed.data.disabled);
  return {
    sourceId: parsed.data.sourceId,
    disabled: parsed.data.disabled,
    items
  };
});

app.get("/admin/autopost/diagnostics", async (request) => autoPostDiagnostics(request.query as Record<string, string | undefined>));

app.get("/admin/feedback/review-queue", async (request) => feedbackReviewQueue(request.query as Record<string, string | undefined>));

app.post("/admin/collect/demo", async () => {
  const result = await collectFromConnectorsOnce(connectorLockKey("manual", startupConnectors), startupConnectors);
  return result;
});

app.post("/admin/collect/all", async (request) => {
  const parsed = collectAllSchema.safeParse(request.body);
  const excludeSourceIds = new Set(parsed.success ? parsed.data?.excludeSourceIds ?? [] : []);
  const connectors = excludeSourceIds.size
    ? activeConnectors.filter((connector) => !excludeSourceIds.has(connector.source.id) && isConnectorCollectable(connector))
    : activeConnectors.filter(isConnectorCollectable);
  const result = await collectFromConnectorsOnce(connectorLockKey("all", connectors), connectors);
  return result;
});

app.post("/admin/collect/:sourceId", async (request, reply) => {
  const { sourceId } = request.params as { sourceId: string };
  const connector = getConnector(sourceId);

  if (!connector) {
    return reply.status(404).send({ error: "source_not_found" });
  }

  if (!isConnectorCollectable(connector)) {
    return {
      collected: 0,
      imported: 0,
      updated: 0,
      skipped: true,
      reason: "source_not_collectable",
      sourceId: connector.source.id
    };
  }

  const result = await collectFromConnectorsOnce(`source:${connector.source.id}`, [connector]);
  return result;
});

app.post("/admin/import", async (request, reply) => {
  const parsed = manualImportSchema.safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: "invalid_payload", details: parsed.error.flatten() });
  }

  const data = parsed.data;
  const raw: RawLead = {
    sourceId: data.sourceId,
    externalId: data.externalId ?? `manual-${Date.now()}`,
    title: data.title,
    body: data.body,
    url: data.url,
    author: data.author,
    budget: data.budget,
    deadline: data.deadline,
    postedAt: data.postedAt ?? new Date().toISOString(),
    languageHint: data.languageHint
  };

  const [lead] = store.upsertRaw([raw]);
  return reply.status(201).send({ item: lead });
});

app.post("/admin/ingest/validate", async (request, reply) => {
  if (!isAuthorizedIngest(request.headers as Record<string, string | string[] | undefined>)) {
    return reply.status(401).send({ error: "unauthorized" });
  }

  const parsed = ingestValidationSchema.safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: "invalid_payload", details: parsed.error.flatten() });
  }

  const rawLeads = (() => {
    if (parsed.data.type === "email") {
      const payload = emailIngestPayloadSchema.safeParse(parsed.data.payload);

      if (!payload.success) {
        return { error: payload.error.flatten() };
      }

      return { items: normalizeEmailIngestPayload(payload.data) };
    }

    const payload = ingestPayloadSchema.safeParse(parsed.data.payload);

    if (!payload.success) {
      return { error: payload.error.flatten() };
    }

    return { items: normalizeWebhookIngestPayload(payload.data) };
  })();

  if ("error" in rawLeads) {
    return reply.status(400).send({ error: "invalid_ingest_payload", details: rawLeads.error });
  }

  return {
    type: parsed.data.type,
    ...buildIngestValidation(rawLeads.items, {
      minScore: parsed.data.minScore ?? Number(process.env.BOT_AUTO_POST_MIN_SCORE ?? 35),
      includeUnknownDates:
        parsed.data.includeUnknownDates ?? process.env.BOT_AUTO_POST_INCLUDE_UNKNOWN_DATES === "true",
      maxAgeHours: Math.max(parsed.data.maxAgeHours ?? Number(process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1)
    })
  };
});

app.post("/admin/ingest/leads", async (request, reply) => {
  if (!isAuthorizedIngest(request.headers as Record<string, string | string[] | undefined>)) {
    return reply.status(401).send({ error: "unauthorized" });
  }

  const parsed = ingestPayloadSchema.safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: "invalid_payload", details: parsed.error.flatten() });
  }

  const startedAt = Date.now();
  const rawLeads = normalizeWebhookIngestPayload(parsed.data);
  const result = store.upsertRawDetailed(rawLeads);
  updateSourceRunsFromUpsert(rawLeads, result.createdItems, result.updatedItems, Date.now() - startedAt);

  return reply.status(result.created > 0 ? 201 : 200).send({
    collected: rawLeads.length,
    imported: result.created,
    updated: result.updated,
    items: result.items
  });
});

app.post("/admin/ingest/email", async (request, reply) => {
  if (!isAuthorizedIngest(request.headers as Record<string, string | string[] | undefined>)) {
    return reply.status(401).send({ error: "unauthorized" });
  }

  const parsed = emailIngestPayloadSchema.safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: "invalid_payload", details: parsed.error.flatten() });
  }

  const startedAt = Date.now();
  const rawLeads = normalizeEmailIngestPayload(parsed.data);
  const result = store.upsertRawDetailed(rawLeads);
  updateSourceRunsFromUpsert(rawLeads, result.createdItems, result.updatedItems, Date.now() - startedAt);

  return reply.status(result.created > 0 ? 201 : 200).send({
    collected: rawLeads.length,
    imported: result.created,
    updated: result.updated,
    items: result.items
  });
});

app.get("/leads", async (request) => {
  const query = request.query as Record<string, string | undefined>;
  const filters: LeadFilters = {};

  if (query.status && statusSchema.safeParse(query.status).success) {
    filters.status = query.status as LeadStatus;
  }

  if (query.language && languageSchema.safeParse(query.language).success) {
    filters.language = query.language as LeadLanguage;
  }

  if (query.sourceId) {
    filters.sourceId = query.sourceId;
  }

  if (query.minScore) {
    filters.minScore = Number(query.minScore);
  }

  if (query.search) {
    filters.search = query.search;
  }

  if (query.tag) {
    filters.tag = query.tag;
  }

  if (query.unannounced === "true") {
    filters.unannounced = true;
    filters.status ??= "new";
    filters.minScore ??= Number(process.env.BOT_AUTO_POST_MIN_SCORE ?? 35);
  }

  const nowMs = Date.now();
  const items = filters.unannounced
    ? store.reserveForAnnouncement(filters, {
        ttlMs: autoPostReservationMs,
        nowMs,
        predicate: autoPostLeadPredicate(query, nowMs)
      })
    : store.list(filters);
  return { total: items.length, items };
});

app.get("/admin/autopost/preview", async (request) => {
  const query = request.query as Record<string, string | undefined>;
  const minScore = Number(query.minScore ?? process.env.BOT_AUTO_POST_MIN_SCORE ?? 35);
  const includeDemo = boolQuery(query.includeDemo, false);
  const includeUnknownDates = boolQuery(query.includeUnknownDates, false);
  const unannounced = boolQuery(query.unannounced, false);
  const maxAgeHours = Math.max(Number(query.maxAgeHours ?? process.env.BOT_AUTO_POST_MAX_AGE_HOURS ?? 72), 1);
  const limit = Math.max(Math.min(Number(query.limit ?? 20), 100), 1);
  const excludedSourceIds = sourceIdSet(query.excludeSourceIds, process.env.BOT_AUTO_POST_EXCLUDE_SOURCE_IDS);

  return buildAutoPostPreview(store.list({ minScore: 0 }), {
    minScore,
    includeDemo,
    includeUnknownDates,
    maxAgeHours,
    limit,
    sourceId: query.sourceId,
    unannounced,
    excludedSourceIds
  });
});

app.get("/leads/:id", async (request, reply) => {
  const { id } = request.params as { id: string };
  const lead = store.get(id);

  if (!lead) {
    return reply.status(404).send({ error: "lead_not_found" });
  }

  return { item: lead };
});

app.post("/leads/:id/announce", async (request, reply) => {
  const { id } = request.params as { id: string };
  const parsed = announcementBodySchema.safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: "invalid_payload", details: parsed.error.flatten() });
  }

  const lead = store.markAnnounced(id, parsed.data?.deliveries ?? []);

  if (!lead) {
    return reply.status(404).send({ error: "lead_not_found" });
  }

  return { item: lead };
});

app.post("/leads/:id/deliveries", async (request, reply) => {
  const { id } = request.params as { id: string };
  const parsed = announcementDeliverySchema.safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: "invalid_payload", details: parsed.error.flatten() });
  }

  const lead = store.recordAnnouncementDelivery(id, parsed.data);

  if (!lead) {
    return reply.status(404).send({ error: "lead_not_found" });
  }

  return { item: lead };
});

app.post("/leads/:id/claim", async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = z.object({ studentName: z.string().optional() }).parse(request.body ?? {});
  const lead = store.claim(id, body.studentName ?? "Ученик курса");

  if (!lead) {
    return reply.status(404).send({ error: "lead_not_found" });
  }

  return { item: lead };
});

app.post("/leads/:id/status", async (request, reply) => {
  const { id } = request.params as { id: string };
  const parsed = z.object({ status: statusSchema }).safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: "invalid_status" });
  }

  const lead = store.updateStatus(id, parsed.data.status);

  if (!lead) {
    return reply.status(404).send({ error: "lead_not_found" });
  }

  return { item: lead };
});

await collectFromConnectorsOnce(connectorLockKey("startup", startupConnectors), startupConnectors);

app.listen({ port, host: "0.0.0.0" }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
