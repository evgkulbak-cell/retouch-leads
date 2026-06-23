import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl } from "./html.js";
import type { LeadConnector } from "./types.js";

type FashionUnitedCompany = {
  name?: string;
  displayName?: string;
};

export type FashionUnitedJob = {
  id: number | string;
  _id?: string;
  slug?: string;
  title?: string;
  teaser?: string;
  city?: string;
  address?: string | null;
  addressRegion?: string | null;
  postalCode?: string | null;
  defaultLocale?: string;
  locales?: string[];
  company?: FashionUnitedCompany;
  publishedAt?: string;
};

type FashionUnitedTarget = {
  baseUrl: string;
  locale: string;
  market: string;
};

const targets: FashionUnitedTarget[] = [
  { baseUrl: "https://fashionunited.com", locale: "en-US", market: "us" },
  { baseUrl: "https://fashionunited.uk", locale: "en-GB", market: "uk" }
];
const queries = ["retoucher", "photo retoucher", "digital retoucher", "image retoucher", "photo editor"];
const directPhotoTitlePattern =
  /\b(?:photo(?:graphy)?\s+retoucher|photo\s+editor|image\s+retoucher|digital\s+retoucher|ecommerce\s+retoucher)\b/i;
const broadRetoucherTitlePattern = /\bretoucher\b/i;
const bodyPhotoSignalPattern =
  /\b(?:photoshop|photographers?|photography|photo\s+(?:editing|retouching|production)|product\s+imagery|ecommerce|content\s+team|image\s+retouching|colour\s+correction|color\s+correction)\b/i;
const titleNoisePattern =
  /\b(?:tailor|tailleur|seamstress|alterations?|atelier|retoucheur|essayeur|fitter|garment\s+(?:repair|alteration)|video\s+editor|graphic\s+designer|visual\s+manager|sales\s+associate|store\s+manager)\b/i;
const bodyNoisePattern = /\b(?:tailoring|alterations?|fitting|garment\s+repair|sewing|atelier)\b/i;
const maxLeadAgeMs = 90 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 5 * 60 * 1000;
let lastFetchAt = 0;
let cachedLeads: RawLead[] = [];

function apolloState(html: string): Record<string, unknown> | undefined {
  const match = html.match(/window\.__APOLLO_STATE__=(\{[\s\S]*?\});<\/script>/);

  if (!match) {
    return undefined;
  }

  try {
    return JSON.parse(match[1]) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function rootQuery(state: Record<string, unknown>): Record<string, unknown> {
  const root = state.ROOT_QUERY;
  return root && typeof root === "object" ? (root as Record<string, unknown>) : {};
}

function connectionArgs(key: string): Record<string, unknown> | undefined {
  const match = key.match(/^jobsConnection\((.+)\)$/);

  if (!match) {
    return undefined;
  }

  try {
    return JSON.parse(match[1]) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function edgeRefs(connection: unknown): string[] {
  if (!connection || typeof connection !== "object") {
    return [];
  }

  const edges = (connection as { edges?: unknown }).edges;

  if (!Array.isArray(edges)) {
    return [];
  }

  return edges
    .map((edge) => {
      if (!edge || typeof edge !== "object") {
        return undefined;
      }

      const node = (edge as { node?: unknown }).node;

      if (!node || typeof node !== "object") {
        return undefined;
      }

      const ref = (node as { __ref?: unknown }).__ref;
      return typeof ref === "string" ? ref : undefined;
    })
    .filter((ref): ref is string => Boolean(ref));
}

function jobFromState(state: Record<string, unknown>, ref: string): FashionUnitedJob | undefined {
  const value = state[ref];

  if (!value || typeof value !== "object") {
    return undefined;
  }

  return value as FashionUnitedJob;
}

export function parseFashionUnitedJobs(html: string, query: string): FashionUnitedJob[] {
  const state = apolloState(html);

  if (!state) {
    return [];
  }

  const jobs = new Map<string, FashionUnitedJob>();

  for (const [key, connection] of Object.entries(rootQuery(state))) {
    const args = connectionArgs(key);

    if (args?.keywords !== query) {
      continue;
    }

    for (const ref of edgeRefs(connection)) {
      const job = jobFromState(state, ref);

      if (job?.id !== undefined) {
        jobs.set(String(job.id), job);
      }
    }
  }

  return [...jobs.values()];
}

function isFresh(postedAt: string, nowMs = Date.now()): boolean {
  const parsed = Date.parse(postedAt);
  return Number.isFinite(parsed) && nowMs - parsed <= maxLeadAgeMs && parsed - nowMs <= 24 * 60 * 60 * 1000;
}

function location(job: FashionUnitedJob): string | undefined {
  return [job.city, job.addressRegion, job.postalCode].filter(Boolean).join(", ") || undefined;
}

function jobUrl(job: FashionUnitedJob, target: FashionUnitedTarget): string | undefined {
  if (!job.slug || job.id === undefined) {
    return undefined;
  }

  return absoluteUrl(`/fashion-jobs/${job.slug}-${job.id}`, target.baseUrl);
}

function isRelevant(job: FashionUnitedJob): boolean {
  const title = job.title ?? "";
  const body = job.teaser ?? "";
  const text = `${title}\n${body}`;

  if (!title || titleNoisePattern.test(title) || bodyNoisePattern.test(body)) {
    return false;
  }

  if (directPhotoTitlePattern.test(title)) {
    return true;
  }

  return broadRetoucherTitlePattern.test(title) && bodyPhotoSignalPattern.test(text);
}

export function fashionUnitedJobToLead(
  job: FashionUnitedJob,
  query = "retoucher",
  target: FashionUnitedTarget = targets[0],
  nowMs = Date.now()
): RawLead | undefined {
  const title = job.title?.trim();
  const url = jobUrl(job, target);
  const postedAt = job.publishedAt ? new Date(job.publishedAt).toISOString() : undefined;

  if (!title || !url || !postedAt || !isFresh(postedAt, nowMs) || !isRelevant(job)) {
    return undefined;
  }

  const author = job.company?.displayName ?? job.company?.name;
  const jobLocation = location(job);
  const body = [
    "FashionUnited job-board match for a photo retouching role.",
    job.teaser,
    author ? `Company: ${author}` : undefined,
    jobLocation ? `Location: ${jobLocation}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "fashionunited-photo-jobs",
    externalId: `${target.market}:${job.id}`,
    title,
    body,
    url,
    author,
    postedAt,
    languageHint: "en",
    metadata: {
      source: "fashionunited",
      query,
      market: target.market,
      locale: job.defaultLocale ?? target.locale,
      postedAtKnown: true,
      location: jobLocation ?? null,
      requiresWorkAuthorizationCheck: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

function searchUrl(target: FashionUnitedTarget, query: string): string {
  return absoluteUrl(`/fashion-jobs/search/${encodeURIComponent(query)}`, target.baseUrl);
}

export const fashionUnitedConnector: LeadConnector = {
  source: {
    id: "fashionunited-photo-jobs",
    title: "FashionUnited photo jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичные SSR Apollo данные FashionUnited US/UK по retoucher/photo ключам",
    notes:
      "EN fashion job-board слой. Берем только прямые photo/retoucher роли с известной publishedAt; tailoring/atelier/graphic/video шум отсекается."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return cachedLeads;
    }

    const leads = new Map<string, RawLead>();

    for (const target of targets) {
      for (const query of queries) {
        const response = await fetch(searchUrl(target, query), {
          signal: AbortSignal.timeout(20_000),
          headers: {
            "User-Agent": "Mozilla/5.0 retouch-leads/0.1",
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
          }
        });

        if (!response.ok) {
          throw new Error(`FashionUnited ${target.market} ${response.status}`);
        }

        for (const job of parseFashionUnitedJobs(await response.text(), query)) {
          const lead = fashionUnitedJobToLead(job, query, target);

          if (lead) {
            leads.set(lead.externalId, lead);
          }
        }
      }
    }

    cachedLeads = [...leads.values()];
    lastFetchAt = Date.now();
    return cachedLeads;
  }
};
