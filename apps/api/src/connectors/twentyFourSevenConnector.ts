import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type TwentyFourSevenJob = {
  id: string;
  title: string;
  location?: string;
  salary?: string;
  description?: string;
  url: string;
  applyUrl?: string;
};

const sourceId = "twentyfour-seven-photo-jobs";
const searchEndpoint = "https://www.24seventalent.com/wp-json/wpgb/v2/filter/?action=refresh";
const jobsPageUrl = "https://www.24seventalent.com/jobs/";
const queries = ["retoucher", "photo retoucher"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 5 * 60 * 1000;
const directRetoucherTitlePattern = /\b(?:photo|digital|ecommerce|photoshop|senior|junior|freelance)?[\s/-]*retoucher\b/i;
const noisyTitlePattern = /\b(?:video|videographer|photographer|producer|director|manager|coordinator|merchandise)\b/i;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function cleanLocation(value?: string): string | undefined {
  const location = clean(value).replace(/\s+,/g, ",");
  return location || undefined;
}

function firstMatch(value: string, pattern: RegExp): string | undefined {
  return value.match(pattern)?.[1];
}

function externalId(url: string): string {
  return url.match(/\/job\/[^/]*?(\d+)\/?$/)?.[1] ?? url;
}

function gridBody() {
  return {
    is_main_query: false,
    main_query: [],
    permalink: jobsPageUrl,
    facets: [6, 8, 12, 13, 15, 7, 11, 10, 9],
    lang: "",
    id: "oxygen-element-3",
    is_template: "Oxygen",
    post_id: { 0: 1802, 2: 29 }
  };
}

function searchUrl(query: string): string {
  const url = new URL(searchEndpoint);
  url.searchParams.set("_search_job_title", query);
  return url.toString();
}

export function parseTwentyFourSevenJobs(postsHtml: string): TwentyFourSevenJob[] {
  const jobs: TwentyFourSevenJob[] = [];

  for (const rawChunk of postsHtml.split(/<div id="div_block-4-1801-\d+"/).slice(1)) {
    const chunk = `<div id="div_block-4-1801-${rawChunk}`;
    const title = firstMatch(chunk, /<span\b[^>]*data-id="span-11-1801"[^>]*>([\s\S]*?)<\/span>/i);
    const href = firstMatch(chunk, /\shref="(https:\/\/www\.24seventalent\.com\/job\/[^"#]+\/)"/i);

    if (!title || !href) {
      continue;
    }

    const location = firstMatch(chunk, /<div\b[^>]*data-id="text_block-14-1801"[^>]*>([\s\S]*?)<\/div>/i);
    const salary = firstMatch(chunk, /Salary:\s*<span\b[^>]*data-id="span-23-1801"[^>]*>([\s\S]*?)<\/span>/i);
    const description = firstMatch(chunk, /<span\b[^>]*data-id="span-2901-1802"[^>]*>([\s\S]*?)<\/span>/i);
    const applyUrl = firstMatch(chunk, /\shref="(https:\/\/www\.24seventalent\.com\/job\/[^"#]+\/#job__application)"/i);

    jobs.push({
      id: externalId(href),
      title: clean(title),
      location: cleanLocation(location),
      salary: clean(salary) || undefined,
      description: clean(description) || undefined,
      url: href,
      applyUrl
    });
  }

  return jobs;
}

export function parseTwentyFourSevenPublishedAt(html: string): { postedAt: string; known: boolean } {
  for (const block of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const payload = JSON.parse(block[1]) as {
        datePublished?: string;
        "@graph"?: Array<{ datePublished?: string }>;
      };
      const date = payload.datePublished ?? payload["@graph"]?.find((item) => item.datePublished)?.datePublished;

      if (date) {
        const parsed = new Date(date);

        if (!Number.isNaN(parsed.getTime())) {
          return { postedAt: parsed.toISOString(), known: true };
        }
      }
    } catch {
      // Fall through to the regex fallback below.
    }
  }

  const fallback = firstMatch(html, /"datePublished"\s*:\s*"([^"]+)"/i);

  if (fallback) {
    const parsed = new Date(fallback.replaceAll("\\/", "/"));

    if (!Number.isNaN(parsed.getTime())) {
      return { postedAt: parsed.toISOString(), known: true };
    }
  }

  return { postedAt: new Date().toISOString(), known: false };
}

function isRelevant(job: TwentyFourSevenJob): boolean {
  return directRetoucherTitlePattern.test(job.title) && !noisyTitlePattern.test(job.title);
}

function isRecent(postedAt: string, nowMs: number): boolean {
  return nowMs - Date.parse(postedAt) <= maxLeadAgeMs;
}

export function twentyFourSevenJobToLead(
  job: TwentyFourSevenJob,
  postedAt: { postedAt: string; known: boolean },
  query = "retoucher",
  nowMs = Date.now()
): RawLead | undefined {
  if (!postedAt.known || !isRecent(postedAt.postedAt, nowMs) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    job.location ? `Location: ${job.location}` : undefined,
    job.description
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: job.id,
    title: job.title,
    body: body || job.title,
    url: job.applyUrl ?? job.url,
    budget: job.salary,
    postedAt: postedAt.postedAt,
    languageHint: "en",
    metadata: {
      source: "24seventalent",
      query,
      postedAtKnown: true,
      location: job.location ?? null,
      requiresWorkAuthorizationCheck: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

async function fetchPublishedAt(url: string): Promise<{ postedAt: string; known: boolean }> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });

  if (!response.ok) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  return parseTwentyFourSevenPublishedAt(await response.text());
}

export const twentyFourSevenConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "24 Seven Talent photo jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичный 24 Seven Talent WP Grid Builder endpoint + detail JSON-LD datePublished",
    notes:
      "EN staffing/job-board слой. Импортируем только прямые retoucher/photo retoucher роли с известной датой публикации; photographer/video/producer/coordinator шум отсекается."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      const response = await fetch(searchUrl(query), {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
          "Accept": "application/json",
          "Accept-Language": "en-US,en;q=0.9"
        },
        body: JSON.stringify(gridBody())
      });

      if (!response.ok) {
        throw new Error(`24 Seven Talent ${response.status}`);
      }

      const payload = (await response.json()) as { posts?: string };
      const jobs = parseTwentyFourSevenJobs(payload.posts ?? "").filter(isRelevant);

      for (const job of jobs) {
        const lead = twentyFourSevenJobToLead(job, await fetchPublishedAt(job.url), query);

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
