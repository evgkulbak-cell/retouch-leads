import { scoreLead } from "../core/scoring.js";
import { projectEnv, projectEnvList } from "../config/projectEnv.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type JoobleJob = {
  id?: string;
  title?: string;
  snippet?: string;
  company?: string;
  location?: string;
  link?: string;
  updated?: string;
  type?: string;
  salary?: string;
};

type JoobleResponse = {
  jobs?: JoobleJob[];
};

const defaultQueries = ["photo retoucher", "photo editor", "image retoucher", "retoucher", "photo editing"];
const defaultLocations = ["Remote", "United States", "United Kingdom"];
const directPhotoPattern =
  /(photo\s+retouch|photo\s+editor|photo\s+editing|image\s+editor|image\s+editing|retoucher|retouching|lightroom\s+editor|product\s+photo|ecommerce\s+photo|real\s+estate\s+photo|digital\s+imaging)/i;
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 2 * 60 * 60 * 1000;
let lastFetchAt = 0;

function envList(name: string, fallback: string[]): string[] {
  return projectEnvList(name, fallback);
}

function apiKey(): string | undefined {
  return projectEnv("JOOBLE_API_KEY");
}

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: string): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function isRelevant(job: JoobleJob): boolean {
  return directPhotoPattern.test([job.title, job.snippet, job.type].filter(Boolean).join(" "));
}

export function joobleJobToLead(job: JoobleJob, query: string, location: string): RawLead | undefined {
  const date = parseDate(job.updated);
  const title = clean(job.title);
  const url = job.link;
  const externalId = job.id ?? job.link;

  if (!externalId || !url || !title || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    clean(job.snippet),
    job.location ? `Location: ${clean(job.location)}` : undefined,
    job.type ? `Type: ${clean(job.type)}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "jooble-photo-jobs",
    externalId,
    title,
    body: body || title,
    url,
    author: clean(job.company) || undefined,
    budget: clean(job.salary) || undefined,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "jooble",
      postedAtKnown: date.known,
      query,
      configuredLocation: location,
      location: job.location ?? null,
      jobType: job.type ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const joobleConnector: LeadConnector = {
  source: {
    id: "jooble-photo-jobs",
    title: "Jooble photo jobs",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method: "Jooble REST API по photo retoucher/photo editor ключам",
    notes:
      "Требует JOOBLE_API_KEY. Низкочастотный job aggregator слой; импортируем только прямые photo retoucher/editor совпадения."
  },
  configuration() {
    return apiKey()
      ? {
          status: "ready",
          message: `JOOBLE_API_KEY configured for ${envList("JOOBLE_LOCATIONS", defaultLocations).join(",")}`,
          requiredEnv: ["JOOBLE_API_KEY"]
        }
      : {
          status: "waiting",
          message: "Set JOOBLE_API_KEY to enable Jooble REST API",
          requiredEnv: ["JOOBLE_API_KEY"]
        };
  },
  async collect() {
    const key = apiKey();

    if (!key || Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const query of envList("JOOBLE_QUERIES", defaultQueries)) {
      for (const location of envList("JOOBLE_LOCATIONS", defaultLocations)) {
        const response = await fetch(`https://jooble.org/api/${encodeURIComponent(key)}`, {
          method: "POST",
          signal: AbortSignal.timeout(15_000),
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "retouch-leads/0.1"
          },
          body: JSON.stringify({
            keywords: query,
            location,
            page: 1
          })
        });

        if (!response.ok) {
          throw new Error(`Jooble ${response.status}`);
        }

        const payload = (await response.json()) as JoobleResponse;

        for (const job of payload.jobs ?? []) {
          const lead = joobleJobToLead(job, query, location);

          if (lead) {
            leads.set(lead.externalId, lead);
          }
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
