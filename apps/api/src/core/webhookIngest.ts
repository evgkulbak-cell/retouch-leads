import type { LeadLanguage, RawLead } from "../types.js";

export interface WebhookLeadInput {
  title: string;
  body?: string;
  description?: string;
  url?: string;
  author?: string;
  budget?: string;
  deadline?: string;
  sourceId?: string;
  externalId?: string;
  postedAt?: string;
  receivedAt?: string;
  languageHint?: LeadLanguage;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface WebhookIngestBatch {
  items: WebhookLeadInput[];
}

export type WebhookIngestPayload = WebhookLeadInput | WebhookIngestBatch;

type NormalizedDate = {
  postedAt: string;
  known: boolean;
  source: "posted_at" | "received_at" | "ingested_at" | "ingested_at_unknown";
};

type WebhookNormalizeOptions = {
  assumeMissingDateFresh?: boolean;
};

function parsedDate(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function normalizeOptions(options: WebhookNormalizeOptions = {}): Required<WebhookNormalizeOptions> {
  return {
    assumeMissingDateFresh:
      options.assumeMissingDateFresh ?? process.env.WEBHOOK_INGEST_MISSING_DATE_IS_FRESH !== "false"
  };
}

function normalizeDate(input: WebhookLeadInput, options: Required<WebhookNormalizeOptions>): NormalizedDate {
  const postedAt = parsedDate(input.postedAt);

  if (postedAt) {
    return { postedAt, known: true, source: "posted_at" };
  }

  const receivedAt = parsedDate(input.receivedAt);

  if (receivedAt) {
    return { postedAt: receivedAt, known: true, source: "received_at" };
  }

  if (options.assumeMissingDateFresh) {
    return { postedAt: new Date().toISOString(), known: true, source: "ingested_at" };
  }

  return { postedAt: new Date().toISOString(), known: false, source: "ingested_at_unknown" };
}

function normalizeWebhookLead(
  input: WebhookLeadInput,
  index: number,
  options: Required<WebhookNormalizeOptions>
): RawLead {
  const date = normalizeDate(input, options);
  const body = input.body ?? input.description ?? input.title;

  return {
    sourceId: input.sourceId?.trim() || "external-webhook-ingest",
    externalId: input.externalId ?? input.url ?? `webhook-${input.sourceId ?? "external-webhook-ingest"}-${Date.now()}-${index}`,
    title: input.title,
    body,
    url: input.url,
    author: input.author,
    budget: input.budget,
    deadline: input.deadline,
    postedAt: date.postedAt,
    languageHint: input.languageHint,
    metadata: {
      ...input.metadata,
      ingest: "webhook",
      postedAtKnown: date.known,
      postedAtSource: date.source
    }
  };
}

export function normalizeWebhookIngestPayload(
  payload: WebhookIngestPayload,
  options?: WebhookNormalizeOptions
): RawLead[] {
  const items = "items" in payload ? payload.items : [payload];
  const normalizedOptions = normalizeOptions(options);
  return items.map((item, index) => normalizeWebhookLead(item, index, normalizedOptions));
}
