import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type CoroflotJobCard = {
  id: string;
  title: string;
  company?: string;
  location?: string;
  dateLabel?: string;
  url: string;
};

export type CoroflotJob = CoroflotJobCard & {
  description?: string;
  applyUrl?: string;
};

const sourceId = "coroflot-retoucher-jobs";
const baseUrl = "https://www.coroflot.com";
const queries = ["retoucher", "photo retoucher", "digital retoucher", "photo editor"];
const directTitlePattern = /\b(?:photo|digital|ecommerce|photoshop|senior|junior|freelance)?[\s/-]*retoucher\b/i;
const photoEditorTitlePattern = /\bphoto\s+editor\b/i;
const bodyRetouchPattern =
  /\b(?:digital\s+imaging|retouch(?:er|ing|ed)?|photo(?:graphic|graphy)?\s+(?:works?|assets?|editing|retouching|delivery)|brand\s+photography|post[-\s]?production|color\s+correction|colour\s+correction|photoshop|product\s+(?:look|imagery|images?))\b/i;
const noisyTitlePattern =
  /\b(?:photographer|videographer|video|copywriter|graphic\s+designer|production\s+designer|project\s+manager|art\s+director|creative\s+director|producer|coordinator)\b/i;
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 5 * 60 * 1000;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

const months: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11
};

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function cleanCompany(value?: string): string {
  return clean(value?.replace(/<a\b[\s\S]*?<\/a>/gi, " "));
}

function firstMatch(value: string, pattern: RegExp): string | undefined {
  return value.match(pattern)?.[1];
}

function absoluteCoroflotUrl(value: string): string {
  return new URL(value, baseUrl).toString();
}

function searchUrl(query: string): string {
  const url = new URL("/design-jobs", baseUrl);
  url.searchParams.set("keywords", query);
  return url.toString();
}

export function coroflotDateToIso(
  value: string | undefined,
  nowMs = Date.now()
): { postedAt: string; known: boolean } {
  const normalized = clean(value).toLowerCase();

  if (/\b(?:new|today|just posted|just now)\b/.test(normalized)) {
    return { postedAt: new Date(nowMs).toISOString(), known: true };
  }

  const match = normalized.match(/\b([a-z]{3,9})\s+(\d{1,2})(?:,\s*(\d{4}))?\b/i);

  if (!match) {
    return { postedAt: new Date(nowMs).toISOString(), known: false };
  }

  const month = months[match[1]];

  if (month === undefined) {
    return { postedAt: new Date(nowMs).toISOString(), known: false };
  }

  const now = new Date(nowMs);
  let year = match[3] ? Number(match[3]) : now.getUTCFullYear();
  let parsedMs = Date.UTC(year, month, Number(match[2]), 12, 0, 0);

  if (!match[3] && parsedMs - nowMs > 24 * 60 * 60 * 1000) {
    year -= 1;
    parsedMs = Date.UTC(year, month, Number(match[2]), 12, 0, 0);
  }

  return { postedAt: new Date(parsedMs).toISOString(), known: true };
}

export function parseCoroflotCards(html: string): CoroflotJobCard[] {
  const cards: CoroflotJobCard[] = [];

  for (const match of html.matchAll(/<li\s+data-c-asset-id="([^"]+)"[\s\S]*?<\/li>/gi)) {
    const block = match[0];
    const href = firstMatch(block, /<a\s+href="([^"]+)"[^>]*data-job-id/i);
    const title = clean(firstMatch(block, /<div\s+class="job_title">([\s\S]*?)<\/div>/i));

    if (!href || !title) {
      continue;
    }

    cards.push({
      id: match[1],
      title,
      company: cleanCompany(firstMatch(block, /<div\s+class="company_name">([\s\S]*?)<\/div>/i)) || undefined,
      location: clean(firstMatch(block, /<span\s+class="loc">([\s\S]*?)<\/span>/i)) || undefined,
      dateLabel: clean(firstMatch(block, /<em[^>]*>([\s\S]*?)<\/em>/i)) || undefined,
      url: absoluteCoroflotUrl(href)
    });
  }

  return cards;
}

export function parseCoroflotDetail(card: CoroflotJobCard, html: string): CoroflotJob {
  const title = clean(firstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i)) || card.title;
  const company =
    cleanCompany(firstMatch(html, /<h2\s+class="company_name">([\s\S]*?)<\/h2>/i)) ||
    card.company;
  const location =
    clean(firstMatch(html, /<h2\s+class="location[^"]*">([\s\S]*?)<\/h2>/i)) ||
    card.location;
  const dateLabel =
    clean(firstMatch(html, /<span\s+class="date_posted[^"]*">([\s\S]*?)<\/span>/i)) ||
    card.dateLabel;
  const description = clean(firstMatch(html, /id="job_description_public"[\s\S]*?<p>([\s\S]*?)<\/p>/i));
  const applyHref = firstMatch(html, /<a\s+href="([^"]+)"[^>]*id="apply_via_web_right"/i);

  return {
    ...card,
    title,
    company,
    location,
    dateLabel,
    description: description || undefined,
    applyUrl: applyHref ? absoluteCoroflotUrl(applyHref) : undefined
  };
}

function isRecent(postedAt: string, nowMs: number): boolean {
  const parsed = Date.parse(postedAt);
  return Number.isFinite(parsed) && nowMs - parsed <= maxLeadAgeMs && parsed - nowMs <= 24 * 60 * 60 * 1000;
}

function isRelevant(job: CoroflotJob): boolean {
  if (!job.title || noisyTitlePattern.test(job.title)) {
    return false;
  }

  if (directTitlePattern.test(job.title)) {
    return bodyRetouchPattern.test(job.description ?? "");
  }

  return photoEditorTitlePattern.test(job.title) && bodyRetouchPattern.test(job.description ?? "");
}

export function coroflotJobToLead(
  job: CoroflotJob,
  query = "retoucher",
  nowMs = Date.now()
): RawLead | undefined {
  const date = coroflotDateToIso(job.dateLabel, nowMs);

  if (!date.known || !isRecent(date.postedAt, nowMs) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    job.company ? `Company: ${job.company}` : undefined,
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
    author: job.company,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "coroflot",
      query,
      postedAtKnown: true,
      dateLabel: job.dateLabel ?? null,
      location: job.location ?? null,
      detailUrl: job.url,
      requiresWorkAuthorizationCheck: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

async function fetchDetail(card: CoroflotJobCard): Promise<CoroflotJob | undefined> {
  const response = await fetch(card.url, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
    }
  });

  if (!response.ok) {
    return undefined;
  }

  return parseCoroflotDetail(card, await response.text());
}

export const coroflotConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Coroflot retoucher jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичная Coroflot Design Jobs выдача + detail page по retoucher/photo ключам",
    notes:
      "EN creative job-board слой. Берем только retoucher/photo editor роли, где detail подтверждает digital imaging/photo retouching; generic design/producer/photo-shoot шум отсекается."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      const response = await fetch(searchUrl(query), {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
      });

      if (!response.ok) {
        throw new Error(`Coroflot ${response.status}`);
      }

      for (const card of parseCoroflotCards(await response.text())) {
        const job = await fetchDetail(card);
        const lead = job ? coroflotJobToLead(job, query) : undefined;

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
