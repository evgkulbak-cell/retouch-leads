import { scoreLead } from "../core/scoring.js";
import type { RawLead, SourceConfigurationSummary } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type JobDataApiJob = {
  id?: number | string;
  ext_id?: string;
  company?: {
    name?: string;
  };
  title?: string;
  location?: string;
  types?: Array<{ name?: string }>;
  has_remote?: boolean;
  published?: string;
  description?: string;
  experience_level?: string;
  application_url?: string;
  salary_min?: number;
  salary_max?: number;
  salary_currency?: string;
};

type JobDataApiResponse = {
  results?: JobDataApiJob[];
};

const anonymousSourceUrls = ["https://jobdataapi.com/api/jobs/?title=retoucher&has_remote=true"];
const keyedSourceUrls = [
  "https://jobdataapi.com/api/jobs/?title=photo%20retoucher&has_remote=true",
  ...anonymousSourceUrls,
  "https://jobdataapi.com/api/jobs/?title=photo%20editor&has_remote=true",
  "https://jobdataapi.com/api/jobs/?title=digital%20retoucher&has_remote=true"
];
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 6 * 60 * 60 * 1000;
let lastFetchAttemptAt = 0;

const directRetouchTitlePattern =
  /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|retoucher|digital\s+imaging\s+(?:specialist|artist))\b/i;
const photoEditorTitlePattern =
  /\b(?:photo\s+editor|image\s+editor|photo\s+editing|image\s+editing|post[-\s]?production)\b/i;
const supportingRetouchPattern =
  /\b(?:photo\s+retouch|retouching|retoucher|lightroom|photoshop|capture\s+one|color\s+correction|colour\s+correction|color\s+matching|colour\s+matching|background\s+(?:cleanup|removal|clean-up)|clipping\s+path|product\s+photos?|ecommerce\s+photos?|digital\s+imaging|post[-\s]?production)\b/i;
const noiseTitlePattern =
  /\b(?:photographer|photojournalist|photo\s+desk|picture\s+desk|news\s+photo|video|motion|graphic\s+designer|ux|ui)\b/i;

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

function jobTypes(job: JobDataApiJob): string | undefined {
  return job.types?.map((type) => clean(type.name)).filter(Boolean).join(", ") || undefined;
}

function salaryToString(job: JobDataApiJob): string | undefined {
  const currency = job.salary_currency ?? "USD";

  if (job.salary_min && job.salary_max) {
    return `${currency} ${job.salary_min.toLocaleString("en-US")} - ${job.salary_max.toLocaleString("en-US")}`;
  }

  if (job.salary_min) {
    return `${currency} from ${job.salary_min.toLocaleString("en-US")}`;
  }

  if (job.salary_max) {
    return `${currency} up to ${job.salary_max.toLocaleString("en-US")}`;
  }

  return undefined;
}

function isRelevant(job: JobDataApiJob): boolean {
  const title = clean(job.title);
  const text = [title, job.description].filter(Boolean).join(" ");

  if (!title || noiseTitlePattern.test(title)) {
    return false;
  }

  return directRetouchTitlePattern.test(title) || (photoEditorTitlePattern.test(title) && supportingRetouchPattern.test(text));
}

function authHeaders(): Record<string, string> {
  const key = process.env.JOBDATA_API_KEY?.trim();
  return key ? { Authorization: `Api-Key ${key}` } : {};
}

function sourceUrls(): string[] {
  return process.env.JOBDATA_API_KEY?.trim() ? keyedSourceUrls : anonymousSourceUrls;
}

export function jobDataApiJobToLead(job: JobDataApiJob): RawLead | undefined {
  const date = parseDate(job.published);
  const title = clean(job.title);

  if (!job.id || !title || !job.application_url || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const types = jobTypes(job);
  const body = [
    clean(job.description),
    types ? `Type: ${types}` : undefined,
    job.experience_level ? `Experience: ${clean(job.experience_level)}` : undefined,
    job.location ? `Location: ${clean(job.location)}` : undefined,
    job.has_remote ? "Remote: yes" : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "jobdataapi-photo-jobs",
    externalId: String(job.id),
    title,
    body: body || title,
    url: job.application_url,
    author: clean(job.company?.name) || undefined,
    budget: salaryToString(job),
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "jobdataapi",
      postedAtKnown: date.known,
      extId: job.ext_id ?? null,
      location: job.location ?? null,
      jobType: types ?? null,
      hasRemote: job.has_remote ?? null,
      anonymousAccess: process.env.JOBDATA_API_KEY ? false : true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const jobDataApiConnector: LeadConnector = {
  source: {
    id: "jobdataapi-photo-jobs",
    title: "JobDataAPI photo jobs",
    kind: "official_api",
    languages: ["en"],
    enabled: true,
    method:
      "JobDataAPI `/api/jobs/` по remote photo retoucher/photo editor title-запросам с локальным фильтром ретуши",
    notes:
      "EN remote job-board слой. Anonymous API доступен в ограниченном тестовом режиме; JOBDATA_API_KEY можно добавить для стабильных лимитов."
  },
  configuration(): SourceConfigurationSummary {
    return {
      status: "ready",
      message: process.env.JOBDATA_API_KEY
        ? "JobDataAPI key configured"
        : "Using limited anonymous JobDataAPI access; set JOBDATA_API_KEY for higher limits"
    };
  },
  async collect() {
    if (Date.now() - lastFetchAttemptAt < minFetchIntervalMs) {
      return [];
    }

    lastFetchAttemptAt = Date.now();
    const leads = new Map<string, RawLead>();

    for (const url of sourceUrls()) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "retouch-leads/0.1",
          ...authHeaders()
        }
      });

      if (response.status === 429 && !process.env.JOBDATA_API_KEY?.trim()) {
        return [...leads.values()];
      }

      if (!response.ok) {
        throw new Error(`JobDataAPI ${response.status}`);
      }

      const payload = (await response.json()) as JobDataApiResponse;

      for (const job of payload.results ?? []) {
        const lead = jobDataApiJobToLead(job);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
