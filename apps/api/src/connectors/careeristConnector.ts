import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, decodeHtml, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

export type CareeristJob = {
  id: string;
  title: string;
  url: string;
  body: string;
  location?: string;
  author?: string;
  budget?: string;
  dateLabel?: string;
  postedAt: string;
  postedAtKnown: boolean;
};

const sourceId = "careerist-retoucher-jobs";
const baseUrl = "https://careerist.ru";
const searchUrls = ["https://careerist.ru/search/?category=vacancy&text=%D1%80%D0%B5%D1%82%D1%83%D1%88%D0%B5%D1%80"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 30 * 60 * 1000;
let lastFetchAt = 0;

const monthNumbers: Record<string, number> = {
  января: 0,
  февраль: 1,
  февраля: 1,
  марта: 2,
  апреля: 3,
  мая: 4,
  июня: 5,
  июля: 6,
  августа: 7,
  сентября: 8,
  октября: 9,
  ноября: 10,
  декабря: 11
};
const directRetouchPattern =
  /(?:ретуш|ретушер|обработк[аи]\s+фото|обработк[аи]\s+фотограф|цветокоррекц|предметн[а-яё\s]+съемк|манекенн[а-яё\s]+съемк|photoshop|lightroom)/i;
const hardNoiseTitlePattern =
  /(?:ретушер-продавец|продавец-ретушер|продавец|детский парк|гравировщик|оператор|видеограф|видео|администратор|менеджер|smm|маркетолог|контент-менеджер)/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function cleanTitle(value: string): string {
  return clean(value).replace(/\s*\(\s*/g, " (").replace(/\s*\)\s*/g, ")").trim();
}

function firstMatch(value: string, pattern: RegExp): string | undefined {
  return value.match(pattern)?.[1];
}

function careeristSearchUrl(url: string): string {
  return url;
}

export function careeristDateToIso(label: string | undefined, nowMs = Date.now()): { postedAt: string; known: boolean } {
  const now = new Date(nowMs);
  const normalized = clean(label).toLowerCase();

  if (!normalized) {
    return { postedAt: now.toISOString(), known: false };
  }

  if (normalized.includes("сегодня")) {
    return {
      postedAt: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).toISOString(),
      known: true
    };
  }

  if (normalized.includes("вчера")) {
    return {
      postedAt: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12).toISOString(),
      known: true
    };
  }

  const match = normalized.match(/(\d{1,2})\s+([а-яё]+)(?:\s+(\d{4}))?/i);

  if (!match) {
    return { postedAt: now.toISOString(), known: false };
  }

  const day = Number(match[1]);
  const month = monthNumbers[match[2]];
  const explicitYear = match[3] ? Number(match[3]) : undefined;

  if (!Number.isFinite(day) || month === undefined) {
    return { postedAt: now.toISOString(), known: false };
  }

  let year = explicitYear ?? now.getFullYear();
  let date = new Date(year, month, day, 12);

  if (!explicitYear && date.getTime() - nowMs > 24 * 60 * 60 * 1000) {
    year -= 1;
    date = new Date(year, month, day, 12);
  }

  return { postedAt: date.toISOString(), known: true };
}

function isFresh(postedAt: string, nowMs: number): boolean {
  const parsed = Date.parse(postedAt);
  return Number.isFinite(parsed) && nowMs - parsed <= maxLeadAgeMs && parsed - nowMs <= 24 * 60 * 60 * 1000;
}

function cardParagraphs(block: string): string[] {
  return [...block.matchAll(/<p class=["']card-text["']>([\s\S]*?)<\/p>/gi)]
    .map((match) => clean(match[1]))
    .filter(Boolean);
}

function authorFromBody(body: string): string | undefined {
  return body.match(/Компания\s+["«]([^"»]+)["»]/i)?.[1]?.trim();
}

export function parseCareeristJobs(html: string, nowMs = Date.now()): CareeristJob[] {
  const jobs: CareeristJob[] = [];

  for (const match of html.matchAll(
    /<div[^>]+class=["'][^"']*send-res-from-catalog-container[^"']*["'][^>]*id=["']([^"']+)["'][^>]*>([\s\S]*?)(?=<div[^>]+class=["'][^"']*send-res-from-catalog-container|\s*<div class=["']clearfix["']><\/div><nav|\s*<script|\s*$)/gi
  )) {
    const id = match[1];
    const block = match[2];
    const linkMatch = block.match(/<a class=["'][^"']*vacancyLink[^"']*["']\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);

    if (!linkMatch) {
      continue;
    }

    const paragraphs = cardParagraphs(block);
    const body = paragraphs.sort((left, right) => right.length - left.length)[0] ?? "";
    const budget = paragraphs.find((paragraph) => /руб/i.test(paragraph) && /\d/.test(paragraph));
    const dateLabel = firstMatch(block, /<p class=["']line-36 card-text text-small[^"']*["']>([\s\S]*?)<\/p>/i);
    const date = careeristDateToIso(dateLabel, nowMs);

    jobs.push({
      id,
      title: cleanTitle(linkMatch[2]),
      url: absoluteUrl(decodeHtml(linkMatch[1]), baseUrl),
      body,
      location: clean(firstMatch(block, /<span class=["']text-muted room text-small["']>([\s\S]*?)<\/span>/i)) || undefined,
      author: authorFromBody(body),
      budget,
      dateLabel: clean(dateLabel),
      postedAt: date.postedAt,
      postedAtKnown: date.known
    });
  }

  return jobs;
}

function isRelevant(job: CareeristJob): boolean {
  const text = `${job.title}\n${job.body}`;

  if (!directRetouchPattern.test(text)) {
    return false;
  }

  return !hardNoiseTitlePattern.test(job.title);
}

export function careeristJobToLead(job: CareeristJob, nowMs = Date.now()): RawLead | undefined {
  if (!job.title || !job.url || !isFresh(job.postedAt, nowMs) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    job.body,
    job.author ? `Компания: ${job.author}` : undefined,
    job.location ? `Локация: ${job.location}` : undefined,
    job.budget ? `Зарплата: ${job.budget}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: job.id || job.url,
    title: job.title,
    body: body || job.title,
    url: job.url,
    author: job.author,
    budget: job.budget,
    postedAt: job.postedAt,
    languageHint: "ru",
    metadata: {
      source: "careerist",
      postedAtKnown: job.postedAtKnown,
      location: job.location ?? null
    }
  };

  return scoreLead(lead).score >= 30 ? lead : undefined;
}

export const careeristConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Careerist.ru retoucher jobs",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичная выдача Careerist.ru `/jobs-retusher/` с карточками вакансий и датами",
    notes:
      "RU job-board слой без API-ключа. Импортируем только вакансии с прямыми retouch/photo-processing сигналами; продавцов, видео и общий маркетинг отсекаем."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const nowMs = Date.now();
    const leads = new Map<string, RawLead>();

    for (const url of searchUrls.map(careeristSearchUrl)) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(20_000),
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Careerist ${response.status}`);
      }

      for (const job of parseCareeristJobs(await response.text(), nowMs)) {
        const lead = careeristJobToLead(job, nowMs);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
