import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText, idFromUrl } from "./html.js";
import type { LeadConnector } from "./types.js";

type DribbbleJob = {
  id: string;
  title: string;
  company?: string;
  url: string;
  location?: string;
  relativeDate?: string;
  postedAt: string;
  postedAtKnown: boolean;
};

const baseUrl = "https://dribbble.com";
const queries = ["photo retoucher", "retoucher", "photo editor", "image editor", "photoshop"];
const directTitlePattern =
  /\b(?:photo\s+retoucher|digital\s+retoucher|beauty\s+retoucher|ecommerce\s+retoucher|retoucher|photo\s+editor|image\s+editor|photoshop\s+retoucher)\b/i;
const titleNoisePattern =
  /\b(?:graphic\s+(?:artist|designer)|presentation\s+designer|visual\s+storyteller|brand\s+designer|marketing\s+lead|product\s+designer|ui\/ux|ux\s+designer|web\s+designer|motion\s+designer|video\s+editor|illustrator|logo|ai\s+specialist)\b/i;
const maxLeadAgeMs = 90 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 5 * 60 * 1000;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function firstMatch(block: string | undefined, pattern: RegExp): string | undefined {
  return block?.match(pattern)?.[1];
}

export function dribbbleRelativeDateToIso(
  value: string | undefined,
  nowMs = Date.now()
): { postedAt: string; known: boolean } {
  const normalized = clean(value).replace(/^posted\s+/i, "").replace(/^about\s+/i, "").toLowerCase();

  if (!normalized) {
    return { postedAt: new Date(nowMs).toISOString(), known: false };
  }

  if (/\b(?:just now|today)\b/.test(normalized)) {
    return { postedAt: new Date(nowMs).toISOString(), known: true };
  }

  if (/\byesterday\b/.test(normalized)) {
    return { postedAt: new Date(nowMs - 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  const amount = Number(normalized.match(/\b(\d+)\b/)?.[1] ?? 1);

  if (!Number.isFinite(amount)) {
    return { postedAt: new Date(nowMs).toISOString(), known: false };
  }

  if (/\b(?:mins?|minutes?)\s+ago\b/.test(normalized)) {
    return { postedAt: new Date(nowMs - amount * 60 * 1000).toISOString(), known: true };
  }

  if (/\b(?:hours?|hrs?)\s+ago\b/.test(normalized)) {
    return { postedAt: new Date(nowMs - amount * 60 * 60 * 1000).toISOString(), known: true };
  }

  if (/\bdays?\s+ago\b/.test(normalized)) {
    return { postedAt: new Date(nowMs - amount * 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  if (/\bweeks?\s+ago\b/.test(normalized)) {
    return { postedAt: new Date(nowMs - amount * 7 * 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  if (/\bmonths?\s+ago\b/.test(normalized)) {
    return { postedAt: new Date(nowMs - amount * 30 * 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  return { postedAt: new Date(nowMs).toISOString(), known: false };
}

function jobBlocks(html: string): string[] {
  return html
    .split(/<li\b[^>]*class="[^"]*\bjob-list-item\b[^"]*"[^>]*>/i)
    .slice(1)
    .map((chunk) => `<li class="job-list-item">${chunk.split(/<\/li>/i)[0] ?? chunk}</li>`);
}

export function parseDribbbleJobs(html: string, nowMs = Date.now()): DribbbleJob[] {
  const jobs: DribbbleJob[] = [];

  for (const block of jobBlocks(html)) {
    const href = firstMatch(block, /<a\b[^>]*class="[^"]*\bjob-link\b[^"]*"[^>]*href="([^"]+)"/i)
      ?? firstMatch(block, /<a\b[^>]*class="[^"]*\bform-btn\b[^"]*"[^>]*href="([^"]+)"/i);
    const title = clean(firstMatch(block, /<h4\b[^>]*class="[^"]*\bjob-board-job-title\b[^"]*"[^>]*>([\s\S]*?)<\/h4>/i));

    if (!href || !title) {
      continue;
    }

    const url = absoluteUrl(href, baseUrl);
    const company = clean(firstMatch(block, /<span\b[^>]*class="[^"]*\bjob-board-job-company\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i));
    const relativeDate = clean(firstMatch(block, /<div\b[^>]*class="[^"]*\bposted-on\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i));
    const date = dribbbleRelativeDateToIso(relativeDate, nowMs);
    const location = /\bRemote\b/i.test(clean(block)) ? "Remote" : undefined;

    jobs.push({
      id: idFromUrl(new URL(url).pathname),
      title,
      company,
      url,
      location,
      relativeDate,
      postedAt: date.postedAt,
      postedAtKnown: date.known
    });
  }

  return jobs;
}

function isFresh(postedAt: string): boolean {
  const parsed = Date.parse(postedAt);
  return !Number.isNaN(parsed) && Date.now() - parsed <= maxLeadAgeMs && parsed - Date.now() <= 24 * 60 * 60 * 1000;
}

function isRelevant(job: DribbbleJob): boolean {
  return directTitlePattern.test(job.title) && !titleNoisePattern.test(job.title);
}

export function dribbbleJobToLead(job: DribbbleJob, query = "photo retoucher"): RawLead | undefined {
  if (!job.id || !job.title || !job.url || !job.postedAtKnown || !isFresh(job.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    "Direct Dribbble job-board match for a photo editing or retouching role.",
    job.company ? `Company: ${job.company}` : undefined,
    job.location ? `Location: ${job.location}` : undefined,
    job.relativeDate ? `Posted: ${job.relativeDate}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "dribbble-photo-jobs",
    externalId: job.id,
    title: job.title,
    body,
    url: job.url,
    author: job.company,
    postedAt: job.postedAt,
    languageHint: "en",
    metadata: {
      source: "dribbble",
      query,
      postedAtKnown: true,
      relativeDate: job.relativeDate ?? null,
      location: job.location ?? null,
      remote: job.location === "Remote"
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

function searchUrl(query: string): string {
  const url = new URL("/jobs", baseUrl);
  url.searchParams.set("keyword", query);
  return url.toString();
}

export const dribbbleConnector: LeadConnector = {
  source: {
    id: "dribbble-photo-jobs",
    title: "Dribbble photo jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичная HTML-выдача Dribbble Jobs по photo/retoucher/photoshop ключам",
    notes:
      "EN creative job-board слой. Импортируем только прямые Photo Retoucher/Photo Editor/Image Editor заголовки; generic Photoshop/graphic design карточки отсекаются."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      const response = await fetch(searchUrl(query), {
        signal: AbortSignal.timeout(20_000),
        headers: {
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
      });

      if (!response.ok) {
        throw new Error(`Dribbble ${response.status}`);
      }

      for (const job of parseDribbbleJobs(await response.text())) {
        const lead = dribbbleJobToLead(job, query);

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
