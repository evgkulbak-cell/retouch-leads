import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

export type GuruJob = {
  id: string;
  title: string;
  body: string;
  url: string;
  budget?: string;
  deadline?: string;
  postedLabel: string;
  quotes?: number;
  skillPage: string;
};

const sourceId = "guru-photo-retouch-jobs";
const baseUrl = "https://www.guru.com";
const maxLeadAgeMs = 90 * 24 * 60 * 60 * 1000;
const sourceUrls = [
  "https://www.guru.com/d/jobs/c/design-art/sc/photo-image-restoration-editing/",
  "https://www.guru.com/d/jobs/c/design-art/skill/photo-and-image-editing/",
  "https://www.guru.com/d/jobs/c/design-art/skill/photo-retouching/",
  "https://www.guru.com/d/jobs/c/design-art/skill/beauty-retouching/",
  "https://www.guru.com/d/jobs/c/design-art/skill/object-removal/",
  "https://www.guru.com/d/jobs/c/design-art/skill/ghost-mannequin/"
];

const monthIndexes: Record<string, number> = {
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

const relevancePattern =
  /\b(?:photo|image|product photos?|ecommerce|ghost mannequin|beauty|hair)\b[\s\S]{0,120}\b(?:retouch(?:ing)?|editing|edit|restoration|background removal|object removal|cleanup|masking|color balancing)\b|\b(?:photo retouch(?:ing)?|photo editing|image editing|image restoration|background removal|object removal|ghost mannequin|beauty retouching|hair masking)\b/i;

const noisePattern =
  /\b(?:video|animator|animation|motion|storyboard|logo|brand identity|typography|packaging|voice over|manuscript|book formatter|social media|ai storyboard|midjourney|stable diffusion|graphic designer)\b/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function sanitizeGuruUrl(href: string): string {
  const withoutSearchUrl = href.split("&SearchUrl=")[0] ?? href;
  return absoluteUrl(withoutSearchUrl, baseUrl);
}

export function guruRelativeDateToIso(value: string, nowMs = Date.now()): { postedAt: string; known: boolean } {
  const normalized = clean(value).toLowerCase();

  if (!normalized) {
    return { postedAt: new Date(nowMs).toISOString(), known: false };
  }

  const relative = normalized.match(/(?:(\d+)|an?|one)\s*(min|mins|minute|minutes|hr|hrs|hour|hours|day|days|week|weeks|month|months)\s+ago/);

  if (relative) {
    const amountText = relative[1] ?? relative[0];
    const amount = /^(a|an|one)/.test(amountText) ? 1 : Number(amountText);
    const unit = relative[2];
    const unitMs =
      unit.startsWith("min")
        ? 60 * 1000
        : unit.startsWith("hr") || unit.startsWith("hour")
          ? 60 * 60 * 1000
          : unit.startsWith("day")
            ? 24 * 60 * 60 * 1000
            : unit.startsWith("week")
              ? 7 * 24 * 60 * 60 * 1000
              : 30 * 24 * 60 * 60 * 1000;

    return { postedAt: new Date(nowMs - amount * unitMs).toISOString(), known: true };
  }

  if (normalized === "yesterday") {
    return { postedAt: new Date(nowMs - 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  const absolute = normalized.match(/(?:on\s+)?([a-z]+)\s+(\d{1,2}),\s*(\d{4})/i);

  if (absolute) {
    const month = monthIndexes[absolute[1]];
    const day = Number(absolute[2]);
    const year = Number(absolute[3]);

    if (month !== undefined && Number.isFinite(day) && Number.isFinite(year)) {
      return { postedAt: new Date(Date.UTC(year, month, day, 12, 0, 0)).toISOString(), known: true };
    }
  }

  return { postedAt: new Date(nowMs).toISOString(), known: false };
}

function isFresh(postedAt: string, known: boolean): boolean {
  if (!known) {
    return false;
  }

  return Date.now() - Date.parse(postedAt) <= maxLeadAgeMs;
}

function isRelevant(job: Pick<GuruJob, "title" | "body">): boolean {
  const text = `${job.title}\n${job.body}`;
  return relevancePattern.test(text) && !noisePattern.test(text);
}

function parseBudget(html: string): string | undefined {
  const budget = clean(html.match(/<div class="jobRecord__budget">([\s\S]*?)<\/div>/)?.[1]);
  return budget || undefined;
}

export function parseGuruJobs(html: string, skillPage = "unknown"): GuruJob[] {
  const jobs: GuruJob[] = [];

  for (const match of html.matchAll(/<div class="record jobRecord" data-gid="(\d+)">([\s\S]*?)<\/job-record>/g)) {
    const id = match[1];
    const card = match[2];
    const link = card.match(/<h2[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);

    if (!link) {
      continue;
    }

    const title = clean(link[2]);
    const body = clean(card.match(/<p class="jobRecord__desc"[^>]*>([\s\S]*?)<\/p>/)?.[1]);
    const postedLabel = clean(card.match(/Posted\s*<strong>([\s\S]*?)<\/strong>/)?.[1]);
    const quotes = Number(card.match(/<strong>(\d+)<\/strong>\s*Quotes Received/)?.[1] ?? "");
    const deadline = clean(card.match(/Send before\s*<strong>([\s\S]*?)<\/strong>/)?.[1]);

    jobs.push({
      id,
      title,
      body,
      url: sanitizeGuruUrl(link[1]),
      budget: parseBudget(card),
      deadline: deadline || undefined,
      postedLabel,
      quotes: Number.isFinite(quotes) ? quotes : undefined,
      skillPage
    });
  }

  return jobs;
}

export function guruJobToLead(job: GuruJob, nowMs = Date.now()): RawLead | undefined {
  const date = guruRelativeDateToIso(job.postedLabel, nowMs);

  if (!isFresh(date.postedAt, date.known) || !isRelevant(job)) {
    return undefined;
  }

  return {
    sourceId,
    externalId: job.id,
    title: job.title,
    body: job.body || job.title,
    url: job.url,
    budget: job.budget,
    deadline: job.deadline,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "guru",
      postedAtKnown: date.known,
      postedLabel: job.postedLabel || null,
      quotes: job.quotes ?? null,
      skillPage: job.skillPage
    }
  };
}

export const guruConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Guru photo retouching jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method:
      "Публичные Guru skill pages: Photo/Image Restoration & Editing, Photo Retouching, Object Removal, Ghost Mannequin",
    notes:
      "Собираем EN-проекты из узких Guru skill-страниц. Перед откликом нужно проверить аккаунт Guru, SafePay, доступные страны и payout."
  },
  async collect() {
    const leads = new Map<string, RawLead>();

    for (const url of sourceUrls) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Guru ${response.status} ${url}`);
      }

      for (const job of parseGuruJobs(await response.text(), url)) {
        const lead = guruJobToLead(job);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
