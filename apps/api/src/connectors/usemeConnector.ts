import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText, idFromUrl } from "./html.js";
import type { LeadConnector } from "./types.js";

export type UsemeJob = {
  id: string;
  title: string;
  body: string;
  url: string;
  author?: string;
  budget?: string;
  category?: string;
  status: string;
  daysLeft?: number;
  offerCount?: number;
  finished: boolean;
};

const sourceId = "useme-photo-retouch-jobs";
const baseUrl = "https://useme.com";
const queries = [
  "photo retouching",
  "photo retoucher",
  "retoucher",
  "retusz",
  "retusz zdjęć",
  "editing product photos",
  "product photo editing"
];
const minFetchIntervalMs = 5 * 60 * 1000;
let lastFetchAt = 0;

const directPhotoWorkPatterns = [
  /\bphoto\s+retouch(?:ing|er)?\b/i,
  /\bretouch(?:ing)?\s+(?:\w+\s+){0,4}photos?\b/i,
  /\bprofessional\s+photo\s+retoucher\b/i,
  /\bproduct\s+(?:photos?|images?)\s+(?:retouch(?:ing)?|edit(?:ing)?|enhance|cleanup|clean-up)\b/i,
  /\b(?:editing|edit|preparing)\s+(?:product\s+|interior\s+design\s+|existing\s+)?photos?\b/i,
  /\benhance\s+existing\s+product\s+photos?\b/i,
  /\bphotoshop\b.{0,80}\b(?:retouch|photo|portrait|product)\b/i,
  /\bretuszer(?:ka)?\s+zdj[eę]?[cć]\b/i,
  /\bretusz(?:u|em|owanie|ować|owac)?\s+(?:zdj[eę]?[cć]|portret|produkt|fotograf)\b/i,
  /\bedycj[aię]\s+(?:serii\s+)?zdj[eę]?[cć]\b/i,
  /\bprofesjonaln[a-ząćęłńóśźż]*\s+edycj[a-ząćęłńóśźż]*\s+zdj[eę]?[cć]\b/i
];

const broadCreativeNoisePatterns = [
  /\b(?:social media|content creator|tiktok|instagram|reels|video|motion|premiere pro|ugc video)\b/i,
  /\b(?:logo|branding|brochure|flyer|business card|illustration|icons?|book graphics?)\b/i,
  /\b(?:website development|web developer|ai image generation|ml\/mlops|translation)\b/i
];

const directRetouchOverridePatterns = [
  /\bretouch/i,
  /\bretusz/i,
  /\bretuszer/i,
  /\bproduct\s+(?:photos?|images?)\s+(?:retouch|edit|enhance)\b/i
];

function searchUrl(query: string): string {
  const url = new URL("/en/jobs/", baseUrl);
  url.searchParams.set("query", query);
  url.searchParams.set("order_by", "-published_on");
  return url.toString();
}

function extractTag(html: string, pattern: RegExp): string | undefined {
  const value = html.match(pattern)?.[1];
  return value ? htmlToText(value) : undefined;
}

function extractBlock(html: string, className: string): string | undefined {
  const match = html.match(new RegExp(`<[^>]+class=["'][^"']*${className}[^"']*["'][^>]*>[\\s\\S]*?<\\/div>`, "i"));
  return match?.[0];
}

function externalIdFromUrl(url: string): string {
  return url.match(/,(\d+)\/?$/)?.[1] ?? idFromUrl(url);
}

function daysLeftFromStatus(status: string): number | undefined {
  const match = status.match(/(\d+)\s+days?\s+left/i);
  return match ? Number(match[1]) : undefined;
}

function isRelevantUsemeJob(job: UsemeJob): boolean {
  const text = `${job.title}\n${job.body}\n${job.category ?? ""}`;
  const hasDirectPhotoWork = directPhotoWorkPatterns.some((pattern) => pattern.test(text));

  if (!hasDirectPhotoWork) {
    return false;
  }

  const hasBroadCreativeNoise = broadCreativeNoisePatterns.some((pattern) => pattern.test(text));
  const hasDirectRetouchOverride = directRetouchOverridePatterns.some((pattern) => pattern.test(text));

  return !hasBroadCreativeNoise || hasDirectRetouchOverride;
}

export function parseUsemeJobs(html: string): UsemeJob[] {
  const jobs: UsemeJob[] = [];

  for (const rawCard of html.split(/<article class=["']job["']>/i).slice(1)) {
    const card = rawCard.split(/<\/article>/i)[0] ?? rawCard;
    const titleLink = card.match(/<a[^>]+class=["'][^"']*job__title-link[^"']*["'][^>]*>[\s\S]*?<\/a>/i)?.[0];

    if (!titleLink) {
      continue;
    }

    const href = titleLink.match(/href=["']([^"']+)["']/i)?.[1];
    const title = htmlToText(titleLink);

    if (!href || !title) {
      continue;
    }

    const url = absoluteUrl(href, baseUrl);
    const dateBlock = extractBlock(card, "job__header-details--date");
    const offersBlock = extractBlock(card, "job__header-details--offers");
    const budgetBlock = extractBlock(card, "job__budget");
    const categoryBlock = extractBlock(card, "job__category");
    const status = dateBlock ? htmlToText(dateBlock) : "";
    const body = extractTag(card, /<p class=["']mb-0 pb-0["']>([\s\S]*?)<\/p>/i) ?? title;
    const offerCountValue = offersBlock ? htmlToText(offersBlock).match(/\d+/)?.[0] : undefined;

    jobs.push({
      id: externalIdFromUrl(url),
      title,
      body,
      url,
      author: card.match(/<strong[^>]+aria-label=["']([^"']+)["'][^>]*>/i)?.[1],
      budget: budgetBlock ? htmlToText(budgetBlock) : undefined,
      category: categoryBlock ? htmlToText(categoryBlock) : undefined,
      status,
      daysLeft: daysLeftFromStatus(status),
      offerCount: offerCountValue ? Number(offerCountValue) : undefined,
      finished: /\bfinished\b/i.test(status)
    });
  }

  return jobs;
}

export function usemeJobToLead(
  job: UsemeJob,
  query: string,
  nowMs = Date.now(),
  minDaysLeft = Number(process.env.USEME_MIN_DAYS_LEFT ?? 20)
): RawLead | undefined {
  if (job.finished || job.daysLeft === undefined || job.daysLeft < minDaysLeft || !isRelevantUsemeJob(job)) {
    return undefined;
  }

  return {
    sourceId,
    externalId: job.id,
    title: job.title,
    body: job.body,
    url: job.url,
    author: job.author,
    budget: job.budget,
    deadline: job.status,
    postedAt: new Date(nowMs).toISOString(),
    languageHint: "en",
    metadata: {
      source: "useme",
      query,
      category: job.category ?? null,
      daysLeft: job.daysLeft,
      offerCount: job.offerCount ?? null,
      status: job.status,
      postedAtKnown: true,
      dateSource: "first_seen_active_listing"
    }
  };
}

export const usemeConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Useme freelance jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Public Useme marketplace search listing",
    notes:
      "Подключен осторожно: detail-страницы закрыты Cloudflare, поэтому берем только публичный листинг, активные задания с большим остатком дедлайна и прямыми сигналами ретуши/фотообработки. Сетевой запрос не чаще раза в 5 минут."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const leads = new Map<string, RawLead>();
    const nowMs = Date.now();

    for (const query of queries) {
      const response = await fetch(searchUrl(query), {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Useme ${response.status}`);
      }

      for (const job of parseUsemeJobs(await response.text())) {
        const lead = usemeJobToLead(job, query, nowMs);

        if (!lead || leads.has(lead.externalId)) {
          continue;
        }

        leads.set(lead.externalId, lead);
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
