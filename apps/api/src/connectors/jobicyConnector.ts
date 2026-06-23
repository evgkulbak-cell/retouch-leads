import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type JobicyJob = {
  id?: number | string;
  url?: string;
  jobTitle?: string;
  companyName?: string;
  jobIndustry?: string[];
  jobType?: string[];
  jobGeo?: string;
  jobLevel?: string;
  jobExcerpt?: string;
  jobDescription?: string;
  pubDate?: string;
};

type JobicyResponse = {
  jobs?: JobicyJob[];
};

const sourceUrls = [
  "https://jobicy.com/api/v2/remote-jobs?count=50&tag=design",
  "https://jobicy.com/api/v2/remote-jobs?count=50&industry=design-multimedia"
];
const directPhotoPattern =
  /(photo\s+retouch|photo\s+editor|photo\s+editing|image\s+editor|image\s+editing|retoucher|retouching|lightroom\s+editor|product\s+photo|ecommerce\s+photo|real\s+estate\s+photo|digital\s+imaging)/i;
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 4 * 60 * 60 * 1000;
let lastFetchAt = 0;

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

function joined(value?: string[]): string | undefined {
  return value?.map(clean).filter(Boolean).join(", ") || undefined;
}

function isRelevant(job: JobicyJob): boolean {
  const haystack = [job.jobTitle, job.jobExcerpt, job.jobDescription, job.jobIndustry?.join(" ")]
    .filter(Boolean)
    .join(" ");
  return directPhotoPattern.test(haystack);
}

export function jobicyJobToLead(job: JobicyJob): RawLead | undefined {
  const date = parseDate(job.pubDate);
  const title = clean(job.jobTitle);

  if (!job.id || !job.url || !title || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const industries = joined(job.jobIndustry);
  const jobTypes = joined(job.jobType);
  const body = [
    clean(job.jobExcerpt),
    clean(job.jobDescription),
    industries ? `Industry: ${industries}` : undefined,
    jobTypes ? `Type: ${jobTypes}` : undefined,
    job.jobGeo ? `Location: ${clean(job.jobGeo)}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "jobicy-photo-jobs",
    externalId: String(job.id),
    title,
    body: body || title,
    url: job.url,
    author: clean(job.companyName) || undefined,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "jobicy",
      postedAtKnown: date.known,
      location: job.jobGeo ?? null,
      industry: industries ?? null,
      jobType: jobTypes ?? null,
      level: job.jobLevel ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const jobicyConnector: LeadConnector = {
  source: {
    id: "jobicy-photo-jobs",
    title: "Jobicy photo jobs",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method: "Публичный Jobicy API по design/multimedia с жестким локальным фильтром photo retoucher/editor",
    notes:
      "Низкочастотный EN job-board слой. Jobicy просит указывать источник, вести пользователей на Jobicy для отклика и не дергать API слишком часто; коннектор делает сетевой запрос не чаще раза в 4 часа."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const url of sourceUrls) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Jobicy ${response.status}`);
      }

      const payload = (await response.json()) as JobicyResponse;

      for (const job of payload.jobs ?? []) {
        const lead = jobicyJobToLead(job);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
