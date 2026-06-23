import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type AquentOptions = {
  elasticHost: string;
  elasticJobIndex: string;
  elasticAPIKey: string;
};

type AquentHit = {
  _id: string;
  _source?: {
    job_title?: string;
    job_description?: string;
    job_id?: string;
    location?: string;
    city?: string;
    state?: string;
    country?: string;
    posted_date?: string;
    start_date_formatted?: string;
    placement_type?: string;
    offsite_preference?: string;
    friendly_salary?: string;
    minimum_pay?: number;
    maximum_pay?: number;
    pay_type?: string;
    application_url?: string;
    brand?: string;
    region?: string;
    major_segment?: string;
    segments?: string[];
  };
};

const sourceId = "aquent-photo-jobs";
const optionsPageUrl = "https://aquent.com/find-work";
const queries = ["retoucher", "image retoucher", "photo retoucher"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 10 * 60 * 1000;
const directRetoucherTitlePattern = /\b(?:senior|junior|image|photo|digital|ecommerce)?[\s/-]*retoucher\b/i;
const noisyTitlePattern =
  /\b(?:manager|equipment|photo\s+tech|technician|photographer|video|motion|producer|director|coordinator|assistant)\b/i;
let cachedOptions: AquentOptions | undefined;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: string): { postedAt: string; known: boolean } {
  if (value) {
    const date = new Date(value);

    if (!Number.isNaN(date.getTime())) {
      return { postedAt: date.toISOString(), known: true };
    }
  }

  return { postedAt: new Date().toISOString(), known: false };
}

function isRecent(postedAt: string, nowMs: number): boolean {
  return nowMs - Date.parse(postedAt) <= maxLeadAgeMs;
}

function isRelevantTitle(title: string): boolean {
  return directRetoucherTitlePattern.test(title) && !noisyTitlePattern.test(title);
}

function salary(hit: AquentHit["_source"]): string | undefined {
  const friendly = clean(hit?.friendly_salary);

  if (friendly && friendly !== "Hourly") {
    return friendly;
  }

  const min = hit?.minimum_pay;
  const max = hit?.maximum_pay;
  const type = hit?.pay_type ? ` ${hit.pay_type}` : "";

  if (typeof min === "number" && typeof max === "number" && min > 0 && max > 0) {
    return `$${min}-${max}${type}`;
  }

  if (typeof min === "number" && min > 0) {
    return `$${min}${type}`;
  }

  return undefined;
}

function body(hit: AquentHit["_source"]): string {
  return [
    hit?.location ? `Location: ${clean(hit.location)}` : undefined,
    hit?.placement_type ? `Type: ${clean(hit.placement_type)}` : undefined,
    hit?.offsite_preference ? `Work mode: ${clean(hit.offsite_preference)}` : undefined,
    clean(hit?.job_description)
  ]
    .filter(Boolean)
    .join("\n");
}

function searchBody(query: string) {
  return {
    size: 20,
    query: {
      multi_match: {
        query,
        fields: ["job_title^4", "job_description", "segments", "global_filter_category"]
      }
    },
    sort: [{ posted_date: { order: "desc", unmapped_type: "date" } }]
  };
}

export function parseAquentOptions(html: string): AquentOptions | undefined {
  const match = html.match(/var\s+aqJobsOptions\s*=\s*(\{[\s\S]*?\});/);

  if (!match) {
    return undefined;
  }

  const parsed = JSON.parse(match[1]) as Partial<AquentOptions>;

  if (!parsed.elasticHost || !parsed.elasticJobIndex || !parsed.elasticAPIKey) {
    return undefined;
  }

  return {
    elasticHost: parsed.elasticHost,
    elasticJobIndex: parsed.elasticJobIndex,
    elasticAPIKey: parsed.elasticAPIKey
  };
}

export function aquentHitToLead(hit: AquentHit, query = "retoucher", nowMs = Date.now()): RawLead | undefined {
  const item = hit._source;
  const title = clean(item?.job_title);
  const date = parseDate(item?.posted_date);

  if (!item || !title || !isRelevantTitle(title) || !date.known || !isRecent(date.postedAt, nowMs)) {
    return undefined;
  }

  const lead: RawLead = {
    sourceId,
    externalId: item.job_id ?? hit._id,
    title,
    body: body(item) || title,
    url: item.application_url,
    budget: salary(item),
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "aquent",
      query,
      postedAtKnown: true,
      location: item.location ?? null,
      startDate: item.start_date_formatted ?? null,
      workMode: item.offsite_preference ?? null,
      placementType: item.placement_type ?? null,
      requiresWorkAuthorizationCheck: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

async function fetchOptions(): Promise<AquentOptions> {
  if (cachedOptions) {
    return cachedOptions;
  }

  const response = await fetch(optionsPageUrl, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });

  if (!response.ok) {
    throw new Error(`Aquent options ${response.status}`);
  }

  const options = parseAquentOptions(await response.text());

  if (!options) {
    throw new Error("Aquent options not found");
  }

  cachedOptions = options;
  return options;
}

async function searchAquent(query: string): Promise<AquentHit[]> {
  const options = await fetchOptions();
  const response = await fetch(`${options.elasticHost.replace(/\/$/, "")}/${options.elasticJobIndex}/_search`, {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: {
      "Content-Type": "application/json",
      "Authorization": `ApiKey ${options.elasticAPIKey}`,
      "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
    },
    body: JSON.stringify(searchBody(query))
  });

  if (!response.ok) {
    throw new Error(`Aquent search ${response.status}`);
  }

  const payload = (await response.json()) as { hits?: { hits?: AquentHit[] } };
  return payload.hits?.hits ?? [];
}

export const aquentConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Aquent photo jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичный Aquent frontend Elastic search по retoucher/image retoucher ключам",
    notes:
      "EN staffing/job-board слой. Импортируем только прямые retoucher роли с известной posted_date; photo tech/equipment manager/producer/video/design шум отсекается."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      for (const hit of await searchAquent(query)) {
        const lead = aquentHitToLead(hit, query);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    cachedLeads = [...leads.values()];
    lastFetchAt = Date.now();
    return cachedLeads;
  }
};
