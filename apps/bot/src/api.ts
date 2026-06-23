import type {
  AnnouncementDelivery,
  AutoPostDiagnostics,
  AutoPostPreview,
  CollectionResult,
  FeedbackReviewQueue,
  Lead,
  LeadStatus,
  SourceSummary
} from "./types.js";

const retryableStatuses = new Set([502, 503, 504]);
const retryDelaysMs = [250, 750, 1_500, 3_000];

function apiRetryAttempts(): number {
  return Math.max(Math.min(Number(process.env.BOT_API_RETRY_ATTEMPTS ?? 5), 8), 1);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const apiUrl = process.env.API_URL ?? "http://localhost:4310";
  const attempts = apiRetryAttempts();
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(`${apiUrl}${path}`, {
        headers: {
          "Content-Type": "application/json",
          ...init?.headers
        },
        ...init
      });

      if (response.ok) {
        return response.json() as Promise<T>;
      }

      const body = await response.text();

      if (!retryableStatuses.has(response.status) || attempt >= attempts) {
        throw new Error(`API ${response.status}: ${body}`);
      }

      lastError = new Error(`API ${response.status}: ${body}`);
    } catch (error) {
      if (isAbortError(error) || attempt >= attempts) {
        throw error;
      }

      lastError = error;
    }

    await sleep(retryDelaysMs[Math.min(attempt - 1, retryDelaysMs.length - 1)]);
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function collectAllSources(options: { excludeSourceIds?: string[] } = {}): Promise<CollectionResult> {
  return request<CollectionResult>("/admin/collect/all", {
    method: "POST",
    body: JSON.stringify({
      excludeSourceIds: options.excludeSourceIds?.length ? options.excludeSourceIds : undefined
    })
  });
}

export async function collectSource(sourceId: string): Promise<CollectionResult> {
  return request<CollectionResult>(`/admin/collect/${encodeURIComponent(sourceId)}`, {
    method: "POST",
    body: JSON.stringify({})
  });
}

function leadQuery(filters: { minScore: number; unannounced?: boolean; status?: LeadStatus }): string {
  const params = new URLSearchParams();
  params.set("minScore", String(filters.minScore));

  if (filters.status) {
    params.set("status", filters.status);
  }

  if (filters.unannounced) {
    params.set("unannounced", "true");
  }

  return params.toString();
}

export async function fetchTopLeads(
  limit = 5,
  options: {
    includeDemo: boolean;
    minScore?: number;
    unannounced?: boolean;
    maxAgeHours?: number;
    includeUnknownDates?: boolean;
    status?: LeadStatus;
    excludeSourceIds?: string[];
  }
): Promise<Lead[]> {
  const params = new URLSearchParams(leadQuery({ minScore: options.minScore ?? 35, unannounced: options.unannounced, status: options.status }));
  if (options.excludeSourceIds?.length) {
    params.set("excludeSourceIds", options.excludeSourceIds.join(","));
  }
  const payload = await request<{ total: number; items: Lead[] }>(`/leads?${params.toString()}`);
  const newestAllowedAt =
    options.maxAgeHours && options.maxAgeHours > 0
      ? Date.now() - options.maxAgeHours * 60 * 60 * 1000
      : undefined;
  const items = payload.items
    .filter((lead) => options.includeDemo || lead.sourceId !== "demo-feed")
    .filter((lead) => !options.excludeSourceIds?.includes(lead.sourceId))
    .filter((lead) => options.includeUnknownDates || lead.metadata?.postedAtKnown !== false)
    .filter((lead) => newestAllowedAt === undefined || Date.parse(lead.postedAt) >= newestAllowedAt);
  return limit > 0 ? items.slice(0, limit) : items;
}

export async function fetchAutoPostDiagnostics(options: {
  minScore: number;
  includeDemo: boolean;
  maxAgeHours: number;
  includeUnknownDates: boolean;
  excludeSourceIds?: string[];
  sampleLimit?: number;
}): Promise<AutoPostDiagnostics> {
  const params = new URLSearchParams({
    minScore: String(options.minScore),
    includeDemo: String(options.includeDemo),
    includeUnknownDates: String(options.includeUnknownDates),
    maxAgeHours: String(options.maxAgeHours),
    sampleLimit: String(options.sampleLimit ?? 5)
  });
  if (options.excludeSourceIds?.length) {
    params.set("excludeSourceIds", options.excludeSourceIds.join(","));
  }

  return request<AutoPostDiagnostics>(`/admin/autopost/diagnostics?${params.toString()}`);
}

export async function fetchAutoPostPreview(options: {
  minScore: number;
  includeDemo: boolean;
  maxAgeHours: number;
  includeUnknownDates: boolean;
  limit?: number;
  sourceId?: string;
  unannounced?: boolean;
  excludeSourceIds?: string[];
}): Promise<AutoPostPreview> {
  const params = new URLSearchParams({
    minScore: String(options.minScore),
    includeDemo: String(options.includeDemo),
    includeUnknownDates: String(options.includeUnknownDates),
    maxAgeHours: String(options.maxAgeHours),
    limit: String(options.limit ?? 10)
  });

  if (options.sourceId) {
    params.set("sourceId", options.sourceId);
  }

  if (options.unannounced) {
    params.set("unannounced", "true");
  }
  if (options.excludeSourceIds?.length) {
    params.set("excludeSourceIds", options.excludeSourceIds.join(","));
  }

  return request<AutoPostPreview>(`/admin/autopost/preview?${params.toString()}`);
}

export async function fetchFeedbackReviewQueue(options: {
  minScore: number;
  includeDemo: boolean;
  maxAgeHours: number;
  includeUnknownDates: boolean;
  limit?: number;
  excludeSourceIds?: string[];
}): Promise<FeedbackReviewQueue> {
  const params = new URLSearchParams({
    minScore: String(options.minScore),
    includeDemo: String(options.includeDemo),
    includeUnknownDates: String(options.includeUnknownDates),
    maxAgeHours: String(options.maxAgeHours),
    limit: String(options.limit ?? 10)
  });

  if (options.excludeSourceIds?.length) {
    params.set("excludeSourceIds", options.excludeSourceIds.join(","));
  }

  return request<FeedbackReviewQueue>(`/admin/feedback/review-queue?${params.toString()}`);
}

export async function fetchSources(): Promise<SourceSummary[]> {
  const payload = await request<{ items: SourceSummary[] }>("/sources");
  return payload.items;
}

export async function fetchRuntimeDisabledSources(): Promise<string[]> {
  const payload = await request<{ items: string[] }>("/admin/sources/disabled");
  return payload.items;
}

export async function setSourceDisabled(sourceId: string, disabled: boolean): Promise<{ sourceId: string; disabled: boolean; items: string[] }> {
  return request<{ sourceId: string; disabled: boolean; items: string[] }>("/admin/sources/disabled", {
    method: "POST",
    body: JSON.stringify({ sourceId, disabled })
  });
}

export async function fetchLead(id: string): Promise<Lead | undefined> {
  try {
    const payload = await request<{ item: Lead }>(`/leads/${id}`);
    return payload.item;
  } catch {
    return undefined;
  }
}

export async function claimLead(id: string, studentName: string): Promise<Lead> {
  const payload = await request<{ item: Lead }>(`/leads/${id}/claim`, {
    method: "POST",
    body: JSON.stringify({ studentName })
  });
  return payload.item;
}

export async function recordLeadDelivery(id: string, delivery: AnnouncementDelivery): Promise<Lead> {
  const payload = await request<{ item: Lead }>(`/leads/${id}/deliveries`, {
    method: "POST",
    body: JSON.stringify(delivery)
  });
  return payload.item;
}

export async function markLeadAnnounced(id: string, deliveries: AnnouncementDelivery[] = []): Promise<Lead> {
  const payload = await request<{ item: Lead }>(`/leads/${id}/announce`, {
    method: "POST",
    body: JSON.stringify(deliveries.length > 0 ? { deliveries } : {})
  });
  return payload.item;
}

export async function updateLeadStatus(id: string, status: Lead["status"]): Promise<Lead> {
  const payload = await request<{ item: Lead }>(`/leads/${id}/status`, {
    method: "POST",
    body: JSON.stringify({ status })
  });
  return payload.item;
}
