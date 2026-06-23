import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type WorkableJob = {
  id?: string;
  title?: string;
  state?: string;
  description?: string;
  socialSharingDescription?: string;
  employmentType?: string;
  requirementsSection?: string;
  url?: string;
  applyUrl?: string;
  language?: string;
  locations?: string[];
  location?: {
    city?: string;
    subregion?: string | null;
    countryName?: string;
  };
  created?: string;
  updated?: string;
  company?: {
    title?: string;
    website?: string;
  };
  workplace?: string;
};

type WorkableResponse = {
  totalSize?: number;
  nextPageToken?: string;
  jobs?: WorkableJob[];
};

const sourceId = "workable-photo-jobs";
const queries = ["photo retoucher", "retoucher", "photo editor"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 30 * 60 * 1000;
let lastFetchAt = 0;

const retoucherTitlePattern =
  /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|creative\s+retoucher|retoucher|retoucheur|retoucheuse)\b/i;
const photoEditorTitlePattern =
  /\b(?:photo\s+editor|image\s+editor|lightroom\s+editor|e-?commerce\s+photo\s+editor|product\s+photo\s+editor)\b/i;
const supportingRetouchPattern =
  /\b(?:retouch(?:er|ing)?|retouche|photo\s+editing|image\s+editing|post[-\s]?production|photoshop|lightroom|capture\s+one|colour\s+correction|color\s+correction|background\s+(?:cleanup|removal|clean-up)|e-?commerce\s+(?:photo|image)|product\s+(?:photo|image)|digital\s+imaging|asset\s+delivery)\b/i;
const hardNoiseTitlePattern =
  /\b(?:photographer|fotograf|videographer|video|drone|matterport|motion|animat|vfx|graphic\s+designer|product\s+designer|art\s+director|creative\s+director|internship)\b/i;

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

function isRemote(job: WorkableJob): boolean {
  return job.workplace === "remote" || (job.locations ?? []).some((location) => location === "TELECOMMUTE");
}

function locationLabel(job: WorkableJob): string | undefined {
  const locations = (job.locations ?? []).filter((location) => location !== "TELECOMMUTE").map(clean).filter(Boolean);

  if (locations.length > 0) {
    return locations.join(", ");
  }

  return [job.location?.city, job.location?.subregion ?? undefined, job.location?.countryName]
    .map(clean)
    .filter(Boolean)
    .join(", ") || undefined;
}

function isRelevant(job: WorkableJob): boolean {
  const title = clean(job.title);
  const body = [job.description, job.socialSharingDescription, job.requirementsSection].map(clean).join("\n");
  const text = `${title}\n${body}`;

  if (!title || job.state !== "published" || !isRemote(job)) {
    return false;
  }

  if (hardNoiseTitlePattern.test(title) && !retoucherTitlePattern.test(title)) {
    return false;
  }

  return retoucherTitlePattern.test(title) || (photoEditorTitlePattern.test(title) && supportingRetouchPattern.test(text));
}

export function workableJobToLead(job: WorkableJob): RawLead | undefined {
  const title = clean(job.title);
  const date = parseDate(job.created ?? job.updated);
  const company = clean(job.company?.title) || undefined;

  if (!job.id || !job.url || !title || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const location = locationLabel(job);
  const body = [
    clean(job.description),
    clean(job.requirementsSection),
    company ? `Company: ${company}` : undefined,
    location ? `Location: ${location}` : undefined,
    job.employmentType ? `Type: ${clean(job.employmentType)}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: job.id,
    title,
    body: body || title,
    url: job.url,
    author: company,
    postedAt: date.postedAt,
    languageHint: job.language === "fr" ? "unknown" : "en",
    metadata: {
      source: "workable",
      postedAtKnown: date.known,
      location: location ?? null,
      workplace: job.workplace ?? null,
      employmentType: job.employmentType ?? null,
      companyWebsite: job.company?.website ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

async function fetchWorkableJobs(query: string): Promise<WorkableJob[]> {
  const url = new URL("https://jobs.workable.com/api/v1/jobs");
  url.searchParams.set("query", query);

  const response = await fetch(url, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
    }
  });

  if (!response.ok) {
    throw new Error(`Workable ${response.status}`);
  }

  const payload = (await response.json()) as WorkableResponse;
  return payload.jobs ?? [];
}

export const workableConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Workable photo jobs",
    kind: "official_api",
    languages: ["en", "unknown"],
    enabled: true,
    method: "Публичный Jobs by Workable API `/api/v1/jobs` по retoucher/photo editor запросам",
    notes:
      "No-key foreign job-board слой. API возвращает много broad/старых вакансий, поэтому импортируем только remote/TELECOMMUTE и прямые Retoucher/Photo Editor роли с post-production сигналами."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      for (const job of await fetchWorkableJobs(query)) {
        const lead = workableJobToLead(job);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
