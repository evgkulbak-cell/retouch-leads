import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type EntertainmentCareersSearchJob = {
  id: string;
  title: string;
  company?: string;
  location?: string;
  postedAt?: string;
  body?: string;
  url: string;
  query: string;
};

type EntertainmentCareersDetailJob = EntertainmentCareersSearchJob & {
  description?: string;
  datePosted?: string;
};

type JobPostingJsonLd = {
  "@type"?: string;
  title?: string;
  description?: string;
  datePosted?: string;
  hiringOrganization?: {
    name?: string;
  };
  jobLocation?:
    | {
        address?: {
          addressLocality?: string;
          addressRegion?: string;
          addressCountry?: string;
        };
      }
    | Array<{
        address?: {
          addressLocality?: string;
          addressRegion?: string;
          addressCountry?: string;
        };
      }>;
};

type JobPostingJsonLdRoot = JobPostingJsonLd | { "@graph"?: JobPostingJsonLd[] };

const sourceId = "entertainmentcareers-photo-retouch";
const baseUrl = "https://www.entertainmentcareers.net";
const searchQueries = ["photo-retoucher", "retoucher", "photo-editor"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 5 * 60 * 1000;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

const directRetoucherTitlePattern = /\b(?:photo|digital|e[-\s]?commerce|senior|junior|freelance)?[\s/-]*retoucher\b/i;
const photoEditorTitlePattern = /\bphoto\s+editor\b/i;
const strongPostProductionPattern =
  /\b(?:retouch(?:er|ing)?|post[-\s]?production|photo\s+retouch(?:ing)?|color\s+correction|background\s+cleanup|e[-\s]?commerce\s+(?:product\s+)?imagery|photoshop)\b/i;
const noiseTitlePattern =
  /\b(?:publicist|news|money|story|copy|social media|homepage|video|producer|director|assistant lifestyle|digital content|editorial lead|art director)\b/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function idFromUrl(url: string): string {
  return url.match(/\/job\/(\d+)\/?$/)?.[1] ?? url.replace(/\/$/, "").split("/").at(-1) ?? url;
}

function parseDate(value?: string): string | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = clean(value);
  const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(normalized) ? `${normalized}T12:00:00Z` : `${normalized} 12:00:00 UTC`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function isRecent(postedAt: string, nowMs = Date.now()): boolean {
  return nowMs - Date.parse(postedAt) <= maxLeadAgeMs;
}

function locationFromJsonLd(job: JobPostingJsonLd): string | undefined {
  const location = Array.isArray(job.jobLocation) ? job.jobLocation[0] : job.jobLocation;
  const address = location?.address;
  const value = [address?.addressLocality, address?.addressRegion, address?.addressCountry].filter(Boolean).join(", ");
  return value || undefined;
}

function jsonLdItems(html: string): JobPostingJsonLd[] {
  const items: JobPostingJsonLd[] = [];

  for (const match of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(match[1]) as JobPostingJsonLdRoot;
      const graph = (parsed as { "@graph"?: JobPostingJsonLd[] })["@graph"];
      const candidates: JobPostingJsonLd[] = Array.isArray(graph) ? graph : [parsed as JobPostingJsonLd];
      items.push(...candidates.filter((item) => item["@type"] === "JobPosting" || Boolean(item.title && item.datePosted)));
    } catch {
      // Ignore non-JSON script blocks and use HTML fallbacks.
    }
  }

  return items;
}

export function parseEntertainmentCareersSearch(html: string, query = "photo-retoucher"): EntertainmentCareersSearchJob[] {
  const jobs: EntertainmentCareersSearchJob[] = [];

  for (const chunk of html.split(/<div class="result_block">/i).slice(1)) {
    const link = chunk.match(/<div class="result_title">[\s\S]*?<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);

    if (!link) {
      continue;
    }

    const url = absoluteUrl(link[1], baseUrl);
    const title = clean(link[2]);
    const company = clean(chunk.match(/<div class="result-company">([\s\S]*?)<\/div>/i)?.[1]);
    const location = clean(chunk.match(/<div class="result-location">([\s\S]*?)<\/div>/i)?.[1]);
    const postedAt = parseDate(chunk.match(/<div class="result-dateline">\s*([\s\S]*?)\s*<\/div>/i)?.[1]);
    const body = clean(chunk.match(/<div class="context">([\s\S]*?)<\/div>/i)?.[1]);

    jobs.push({
      id: idFromUrl(url),
      title,
      company: company || undefined,
      location: location || undefined,
      postedAt,
      body: body || undefined,
      url,
      query
    });
  }

  return jobs;
}

export function parseEntertainmentCareersDetail(html: string, fallback: EntertainmentCareersSearchJob): EntertainmentCareersDetailJob {
  const jobPosting = jsonLdItems(html)[0];
  const description =
    clean(jobPosting?.description) || clean(html.match(/<p><b>This is a[\s\S]*?<\/p>/i)?.[0]) || fallback.body;
  const datePosted = parseDate(jobPosting?.datePosted) ?? fallback.postedAt;
  const company = clean(jobPosting?.hiringOrganization?.name) || fallback.company;
  const location = locationFromJsonLd(jobPosting ?? {}) ?? fallback.location;

  return {
    ...fallback,
    title: clean(jobPosting?.title) || fallback.title,
    company,
    location,
    description,
    datePosted
  };
}

function isRelevant(job: Pick<EntertainmentCareersDetailJob, "title" | "body" | "description">): boolean {
  const text = `${job.title}\n${job.body ?? ""}\n${job.description ?? ""}`;
  const title = job.title;

  if (noiseTitlePattern.test(title) && !directRetoucherTitlePattern.test(title)) {
    return false;
  }

  return directRetoucherTitlePattern.test(title) || (photoEditorTitlePattern.test(title) && strongPostProductionPattern.test(text));
}

export function entertainmentCareersJobToLead(
  job: EntertainmentCareersDetailJob,
  nowMs = Date.now()
): RawLead | undefined {
  const postedAt = job.datePosted ?? job.postedAt;

  if (!postedAt || !isRecent(postedAt, nowMs) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    job.company ? `Company: ${job.company}` : undefined,
    job.location ? `Location: ${job.location}` : undefined,
    job.description ?? job.body
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: job.id,
    title: job.title,
    body: body || job.title,
    url: job.url,
    postedAt,
    languageHint: "en",
    metadata: {
      source: "entertainmentcareers",
      query: job.query,
      postedAtKnown: true,
      company: job.company ?? null,
      location: job.location ?? null,
      requiresWorkAuthorizationCheck: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(20_000),
    headers: {
      "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });

  if (!response.ok) {
    throw new Error(`EntertainmentCareers ${response.status} ${url}`);
  }

  return response.text();
}

export const entertainmentCareersConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "EntertainmentCareers photo retouch jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичный поиск EntertainmentCareers по photo-retoucher/retoucher/photo-editor + detail JobPosting JSON-LD",
    notes:
      "EN entertainment/music job-board слой. Импортируем прямые Photo Retoucher роли и Photo Editor только при явных post-production/retouch/Photoshop сигналах; newsroom/video/editorial шум отсекается."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();

    for (const query of searchQueries) {
      const html = await fetchText(`${baseUrl}/jobs/s/${query}/`);
      const searchJobs = parseEntertainmentCareersSearch(html, query).filter((job) =>
        isRelevant({ title: job.title, body: job.body, description: job.body })
      );

      for (const searchJob of searchJobs) {
        const detail = parseEntertainmentCareersDetail(await fetchText(searchJob.url), searchJob);
        const lead = entertainmentCareersJobToLead(detail);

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
