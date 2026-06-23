import { scoreLead } from "../core/scoring.js";
import { projectEnv, projectEnvList } from "../config/projectEnv.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type AdzunaJob = {
  id?: string;
  title?: string;
  description?: string;
  redirect_url?: string;
  created?: string;
  company?: {
    display_name?: string;
  };
  location?: {
    display_name?: string;
    area?: string[];
  };
  salary_min?: number;
  salary_max?: number;
  contract_time?: string;
  contract_type?: string;
  category?: {
    label?: string;
    tag?: string;
  };
};

type AdzunaResponse = {
  results?: AdzunaJob[];
};

const defaultQueries = ["photo retoucher", "photo editor", "image retoucher", "retoucher", "photo editing"];
const defaultCountries = ["gb", "us", "ca", "au"];
const directPhotoPattern =
  /(photo\s+retouch|photo\s+editor|photo\s+editing|image\s+editor|image\s+editing|retoucher|retouching|lightroom\s+editor|product\s+photo|ecommerce\s+photo|real\s+estate\s+photo|digital\s+imaging)/i;
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 2 * 60 * 60 * 1000;
let lastFetchAt = 0;

function envList(name: string, fallback: string[]): string[] {
  return projectEnvList(name, fallback);
}

function appCredentials(): { appId: string; appKey: string } | undefined {
  const appId = projectEnv("ADZUNA_APP_ID");
  const appKey = projectEnv("ADZUNA_APP_KEY");
  return appId && appKey ? { appId, appKey } : undefined;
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

function isRelevant(job: AdzunaJob): boolean {
  return directPhotoPattern.test([job.title, job.description, job.category?.label, job.category?.tag].filter(Boolean).join(" "));
}

function salaryToString(job: AdzunaJob): string | undefined {
  if (job.salary_min && job.salary_max) {
    return `${job.salary_min.toLocaleString("en-US")} - ${job.salary_max.toLocaleString("en-US")}`;
  }

  if (job.salary_min) {
    return `from ${job.salary_min.toLocaleString("en-US")}`;
  }

  if (job.salary_max) {
    return `up to ${job.salary_max.toLocaleString("en-US")}`;
  }

  return undefined;
}

export function adzunaJobToLead(job: AdzunaJob, country = "gb"): RawLead | undefined {
  const date = parseDate(job.created);
  const title = clean(job.title);

  if (!job.id || !job.redirect_url || !title || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const location = job.location?.display_name ?? job.location?.area?.join(", ");
  const body = [
    clean(job.description),
    location ? `Location: ${location}` : undefined,
    job.category?.label ? `Category: ${clean(job.category.label)}` : undefined,
    job.contract_time ? `Time: ${clean(job.contract_time)}` : undefined,
    job.contract_type ? `Contract: ${clean(job.contract_type)}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "adzuna-photo-jobs",
    externalId: `${country}:${job.id}`,
    title,
    body: body || title,
    url: job.redirect_url,
    author: clean(job.company?.display_name) || undefined,
    budget: salaryToString(job),
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "adzuna",
      postedAtKnown: date.known,
      country,
      location: location ?? null,
      category: job.category?.label ?? null,
      contractTime: job.contract_time ?? null,
      contractType: job.contract_type ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

function searchUrl(country: string, query: string, credentials: { appId: string; appKey: string }): string {
  const url = new URL(`https://api.adzuna.com/v1/api/jobs/${country}/search/1`);
  url.searchParams.set("app_id", credentials.appId);
  url.searchParams.set("app_key", credentials.appKey);
  url.searchParams.set("results_per_page", "20");
  url.searchParams.set("what", query);
  url.searchParams.set("content-type", "application/json");
  return url.toString();
}

export const adzunaConnector: LeadConnector = {
  source: {
    id: "adzuna-photo-jobs",
    title: "Adzuna photo jobs",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method: "Official Adzuna Jobs API search по photo retoucher/photo editor ключам",
    notes:
      "Требует ADZUNA_APP_ID и ADZUNA_APP_KEY. Низкочастотный EN job aggregator слой; импортируем только прямые photo retoucher/editor совпадения."
  },
  configuration() {
    return appCredentials()
      ? {
          status: "ready",
          message: `ADZUNA_APP_ID/ADZUNA_APP_KEY configured for ${envList("ADZUNA_COUNTRIES", defaultCountries).join(",")}`,
          requiredEnv: ["ADZUNA_APP_ID", "ADZUNA_APP_KEY"]
        }
      : {
          status: "waiting",
          message: "Set ADZUNA_APP_ID and ADZUNA_APP_KEY to enable Adzuna Jobs API",
          requiredEnv: ["ADZUNA_APP_ID", "ADZUNA_APP_KEY"]
        };
  },
  async collect() {
    const credentials = appCredentials();

    if (!credentials || Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const country of envList("ADZUNA_COUNTRIES", defaultCountries)) {
      for (const query of envList("ADZUNA_QUERIES", defaultQueries)) {
        const response = await fetch(searchUrl(country, query, credentials), {
          signal: AbortSignal.timeout(15_000),
          headers: {
            Accept: "application/json",
            "User-Agent": "retouch-leads/0.1"
          }
        });

        if (!response.ok) {
          throw new Error(`Adzuna ${country} ${response.status}`);
        }

        const payload = (await response.json()) as AdzunaResponse;

        for (const job of payload.results ?? []) {
          const lead = adzunaJobToLead(job, country);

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
