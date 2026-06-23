import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type ArbeitnowJob = {
  slug?: string;
  company_name?: string;
  title?: string;
  description?: string;
  remote?: boolean;
  url?: string;
  tags?: string[];
  job_types?: string[];
  location?: string;
  created_at?: number;
};

type ArbeitnowResponse = {
  data?: ArbeitnowJob[];
};

const sourceUrl = "https://www.arbeitnow.com/api/job-board-api";
const directPhotoPattern =
  /(photo\s+retouch|photo\s+editor|photo\s+editing|image\s+editor|image\s+editing|retoucher|retouching|lightroom\s+editor|product\s+photo|ecommerce\s+photo|real\s+estate\s+photo|digital\s+imaging)/i;
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 60 * 60 * 1000;
let lastFetchAt = 0;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: number): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(value * 1000);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function joined(value?: string[]): string | undefined {
  return value?.map(clean).filter(Boolean).join(", ") || undefined;
}

function isRelevant(job: ArbeitnowJob): boolean {
  const haystack = [job.title, job.description, job.tags?.join(" "), job.job_types?.join(" ")]
    .filter(Boolean)
    .join(" ");
  return directPhotoPattern.test(haystack);
}

export function arbeitnowJobToLead(job: ArbeitnowJob): RawLead | undefined {
  const date = parseDate(job.created_at);
  const title = clean(job.title);

  if (!job.slug || !job.url || !title || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const tags = joined(job.tags);
  const jobTypes = joined(job.job_types);
  const body = [
    clean(job.description),
    tags ? `Tags: ${tags}` : undefined,
    jobTypes ? `Type: ${jobTypes}` : undefined,
    job.location ? `Location: ${clean(job.location)}` : undefined,
    job.remote ? "Remote: yes" : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "arbeitnow-photo-jobs",
    externalId: job.slug,
    title,
    body: body || title,
    url: job.url,
    author: clean(job.company_name) || undefined,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "arbeitnow",
      postedAtKnown: date.known,
      remote: job.remote ?? null,
      location: job.location ?? null,
      tags: tags ?? null,
      jobType: jobTypes ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const arbeitnowConnector: LeadConnector = {
  source: {
    id: "arbeitnow-photo-jobs",
    title: "Arbeitnow photo jobs",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method: "Публичный Arbeitnow job board API с жестким локальным фильтром photo retoucher/editor",
    notes:
      "Низкочастотный EN/EU job-board слой. Общая выдача широкая, поэтому импортируются только прямые photo retoucher/editor/image editing совпадения; сетевой запрос не чаще раза в час."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`Arbeitnow ${response.status}`);
    }

    const payload = (await response.json()) as ArbeitnowResponse;
    const leads = new Map<string, RawLead>();

    for (const job of payload.data ?? []) {
      const lead = arbeitnowJobToLead(job);

      if (lead) {
        leads.set(lead.externalId, lead);
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
