import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText, idFromUrl } from "./html.js";
import type { LeadConnector } from "./types.js";

export type OnlineJobsPhJob = {
  id: string;
  title: string;
  url: string;
  body?: string;
  budget?: string;
  employmentType?: string;
  tags: string[];
  postedAt: string;
  postedAtKnown: boolean;
  postedAtLabel?: string;
};

const sourceId = "onlinejobsph-photo-jobs";
const baseUrl = "https://www.onlinejobs.ph";
const queries = ["photo retoucher", "photo editor", "photo editing", "real estate photo editor", "lightroom editor"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 5 * 60 * 1000;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

const directTitlePattern =
  /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|photo\s+editor|image\s+editor|real\s+estate\s+photo\s+editor|wedding\s+photo\s+editor|product\s+photo\s+editor|lightroom\s+editor)\b/i;
const directPhotoWorkPattern =
  /\b(?:photo\s+retouch(?:er|ing)?|retouch\s+(?:a\s+batch\s+of\s+)?(?:brand\s+|product\s+|portrait\s+|real\s+estate\s+)?photos?|photo\s+editing|photo\s+editor|image\s+editing|color\s+and\s+tone\s+correction|color\s+correction|tone\s+correction|background\s+removal|real\s+estate\s+photos?|product\s+photos?|lightroom|photoshop|photo\s+retouching)\b/i;
const titleHardNoisePattern =
  /\b(?:photographer|photography|photo\s+booth|graphic\s+designer|brand\s+designer|logo\s+designer|video\s+editor|video\s+editing|motion\s+graphics?|content\s+creator|social\s+media\s+manager|virtual\s+assistant|ecommerce\s+specialist|amazon\s+specialist|shopify)\b/i;
const bodyHardNoisePattern =
  /\b(?:shoot\s+photos?|take\s+photos?|product\s+photography|video\s+editing|reels?|tiktok|youtube|premiere\s+pro|after\s+effects|motion\s+graphics|logo\s+design|brand\s+identity|canva|seo|listing\s+optimization|product\s+listing|data\s+entry|virtual\s+assistant|customer\s+support|inventory\s+management)\b/i;

function clean(value?: string): string {
  return htmlToText(value ?? "")
    .replace(/\bSee More\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function firstMatch(value: string, pattern: RegExp): string | undefined {
  return value.match(pattern)?.[1];
}

function stripBadges(value: string): string {
  return value.replace(/<span\b[\s\S]*?<\/span>/gi, " ");
}

function parseTags(block: string): string[] {
  return [...block.matchAll(/<a\b[^>]*class=['"][^'"]*\bbadge\b[^'"]*['"][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((match) => clean(match[1]))
    .filter(Boolean);
}

function searchUrl(query: string): string {
  const url = new URL("/jobseekers/jobsearch", baseUrl);
  url.searchParams.set("jobkeyword", query);
  return url.toString();
}

export function onlineJobsPhDateToIso(
  localValue: string | undefined,
  utcValue: string | undefined
): { postedAt: string; known: boolean } {
  const utc = clean(utcValue);
  const local = clean(localValue);

  if (utc) {
    const parsed = Date.parse(`${utc.replace(" ", "T")}Z`);
    if (!Number.isNaN(parsed)) {
      return { postedAt: new Date(parsed).toISOString(), known: true };
    }
  }

  if (local) {
    const parsed = Date.parse(`${local.replace(" ", "T")}+08:00`);
    if (!Number.isNaN(parsed)) {
      return { postedAt: new Date(parsed).toISOString(), known: true };
    }
  }

  return { postedAt: new Date().toISOString(), known: false };
}

function isRecent(postedAt: string, nowMs: number): boolean {
  const parsed = Date.parse(postedAt);
  return !Number.isNaN(parsed) && nowMs - parsed <= maxLeadAgeMs && parsed - nowMs <= 24 * 60 * 60 * 1000;
}

function isRelevant(job: OnlineJobsPhJob): boolean {
  const title = clean(job.title);
  const details = [job.body, job.tags.join(" "), job.employmentType].filter(Boolean).join(" ");
  const text = `${title}\n${details}`;
  const titleHasDirectRole = directTitlePattern.test(title);
  const hasDirectPhotoWork = directPhotoWorkPattern.test(text);

  if (!titleHasDirectRole && !hasDirectPhotoWork) {
    return false;
  }

  if (titleHardNoisePattern.test(title) && !/\bphoto\s+retoucher\b|\bretouch/i.test(title)) {
    return false;
  }

  if (/\b(?:photographer|photography|graphic\s+designer|video\s+editor|virtual\s+assistant|ecommerce\s+specialist)\b/i.test(title)) {
    return false;
  }

  if (bodyHardNoisePattern.test(details) && !/\bretouch(?:er|ing)?\b/i.test(text)) {
    return false;
  }

  return true;
}

export function parseOnlineJobsPhJobs(html: string): OnlineJobsPhJob[] {
  const jobs: OnlineJobsPhJob[] = [];

  for (const block of html
    .split(/<!--\s*Start\s*-->/i)
    .slice(1)
    .map((chunk) => chunk.split(/<!--\s*End\s*-->/i)[0] ?? chunk)) {
    const href = firstMatch(block, /<a\b[^>]*href=["']([^"']*\/jobseekers\/job\/[^"']+)["']/i);
    const h4 = firstMatch(block, /<h4\b[^>]*>([\s\S]*?)<\/h4>/i);

    if (!href || !h4) {
      continue;
    }

    const dateMatch = block.match(/<p\b[^>]*data-temp=["']([^"']+)["'][^>]*data-temp-2=["']([^"']+)["'][^>]*>/i);
    const date = onlineJobsPhDateToIso(dateMatch?.[1], dateMatch?.[2]);
    const url = absoluteUrl(href, baseUrl);

    jobs.push({
      id: idFromUrl(url),
      title: clean(stripBadges(h4)),
      url,
      body: clean(firstMatch(block, /<div\b[^>]*class=["'][^"']*\bdesc\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)) || undefined,
      budget: clean(firstMatch(block, /<dd\b[^>]*class=["'][^"']*\bcol\b[^"']*["'][^>]*>([\s\S]*?)<\/dd>/i)) || undefined,
      employmentType: clean(firstMatch(h4, /<span\b[^>]*class=["'][^"']*\bbadge\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)) || undefined,
      tags: parseTags(block),
      postedAt: date.postedAt,
      postedAtKnown: date.known,
      postedAtLabel: dateMatch?.[1]
    });
  }

  return jobs;
}

export function onlineJobsPhJobToLead(
  job: OnlineJobsPhJob,
  query = "photo retoucher",
  nowMs = Date.now()
): RawLead | undefined {
  if (!job.postedAtKnown || !isRecent(job.postedAt, nowMs) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    job.body,
    job.tags.length > 0 ? `Skills: ${job.tags.join(", ")}` : undefined,
    job.employmentType ? `Type: ${job.employmentType}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: job.id,
    title: job.title,
    body: body || job.title,
    url: job.url,
    budget: job.budget,
    postedAt: job.postedAt,
    languageHint: "en",
    metadata: {
      source: "onlinejobs.ph",
      query,
      postedAtKnown: true,
      postedAtLabel: job.postedAtLabel ?? null,
      employmentType: job.employmentType ?? null,
      tags: job.tags.join(", ") || null,
      countryFocus: "Philippines",
      requiresAccountCheck: true,
      requiresPayoutCheck: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const onlineJobsPhConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "OnlineJobs.ph photo jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичная OnlineJobs.ph job search выдача по photo retoucher/photo editor ключам",
    notes:
      "Осторожный EN job-board слой: площадка фокусируется на Филиппинах, поэтому перед откликом нужно проверить аккаунт, страновые ограничения и payout. Импортируем только датированные прямые photo retoucher/photo editor роли; photographer/video/graphic design/VA шум отсекается."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();
    const nowMs = Date.now();
    const errors: string[] = [];

    for (const query of queries) {
      try {
        const response = await fetch(searchUrl(query), {
          signal: AbortSignal.timeout(15_000),
          headers: {
            "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
            "Accept-Language": "en-US,en;q=0.9"
          }
        });

        if (!response.ok) {
          throw new Error(`OnlineJobs.ph ${response.status}`);
        }

        for (const job of parseOnlineJobsPhJobs(await response.text())) {
          const lead = onlineJobsPhJobToLead(job, query, nowMs);

          if (lead) {
            leads.set(lead.externalId, lead);
          }
        }
      } catch (error) {
        errors.push(`${query}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    lastFetchAt = Date.now();

    if (leads.size === 0 && errors.length > 0) {
      if (cachedLeads.length > 0) {
        return cachedLeads;
      }

      throw new Error(`OnlineJobs.ph fetch failed: ${errors.join("; ")}`);
    }

    if (leads.size > 0) {
      cachedLeads = [...leads.values()];
    }

    return cachedLeads;
  }
};
