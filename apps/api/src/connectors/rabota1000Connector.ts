import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

export type Rabota1000Job = {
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

const sourceId = "rabota1000-retoucher-jobs";
const baseUrl = "https://rabota1000.ru";
const searchUrls = ["https://rabota1000.ru/russia/retusher?sort=date"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 30 * 60 * 1000;
let lastFetchAt = 0;

const monthNumbers: Record<string, number> = {
  января: 0,
  февраля: 1,
  марта: 2,
  апреля: 3,
  мая: 4,
  "май": 4,
  июня: 5,
  "июн.": 5,
  июн: 5,
  июля: 6,
  "июл.": 6,
  июл: 6,
  августа: 7,
  "авг.": 7,
  авг: 7,
  сентября: 8,
  "сент.": 8,
  сен: 8,
  октября: 9,
  "окт.": 9,
  окт: 9,
  ноября: 10,
  "нояб.": 10,
  ноя: 10,
  декабря: 11
};
const directRetouchPattern =
  /(?:ретуш|ретушер|обработк[аи]\s+фото|обработк[аи]\s+фотограф|реставрац[а-яё\s]+фото|цветокоррекц|photoshop|lightroom)/i;
const titleRetouchPattern = /(?:ретуш|обработк[аи]\s+фото|обработк[аи]\s+фотограф)/i;
const hardNoiseTitlePattern =
  /(?:ретушер-продавец|продавец-ретушер|продавец|детский парк|гравировщик|оператор|видеограф|видео|администратор|менеджер|smm|маркетолог|контент-менеджер)/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function firstMatch(value: string, pattern: RegExp): string | undefined {
  return value.match(pattern)?.[1];
}

export function rabota1000DateToIso(label: string | undefined, nowMs = Date.now()): { postedAt: string; known: boolean } {
  const now = new Date(nowMs);
  const normalized = clean(label).toLowerCase().replace(/\s*г\.\s*$/, "");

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

function blockTextAfterDate(block: string): string | undefined {
  const afterDate = block.split(/<span class=["'][^"']*bg-blue-100[^"']*["'][^>]*>/i)[1] ?? block;
  const paragraphs = [...afterDate.matchAll(/<p class=["'][^"']*mb-3[^"']*["'][^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => clean(match[1]))
    .filter(Boolean);
  return paragraphs.sort((left, right) => right.length - left.length)[0];
}

function vacancyBlocks(html: string): string[] {
  const marker = "vacancy-list__snippet vacancy";
  const blocks: string[] = [];
  let markerIndex = html.indexOf(marker);

  while (markerIndex >= 0) {
    const start = html.lastIndexOf("<div", markerIndex);
    const nextMarkerIndex = html.indexOf(marker, markerIndex + marker.length);
    const end = nextMarkerIndex >= 0 ? html.lastIndexOf("<div", nextMarkerIndex) : html.length;

    if (start >= 0 && end > start) {
      blocks.push(html.slice(start, end));
    }

    markerIndex = nextMarkerIndex;
  }

  return blocks;
}

export function parseRabota1000Jobs(html: string, nowMs = Date.now()): Rabota1000Job[] {
  const jobs: Rabota1000Job[] = [];

  for (const block of vacancyBlocks(html)) {
    const id =
      firstMatch(block, /data-vacancy-id=["'](\d+)["']/i) ?? firstMatch(block, /href=["']\/vacancy\/(\d+)["']/i);
    const title = clean(firstMatch(block, /<h2[^>]*>([\s\S]*?)<\/h2>/i));
    const href = firstMatch(block, /href=["'](\/vacancy\/\d+)["']/i);
    const dateLabel = firstMatch(block, /<span[^>]+bg-blue-100[^>]*>([\s\S]*?)<\/span>/i);
    const date = rabota1000DateToIso(dateLabel, nowMs);
    const companyBlock = firstMatch(block, /<div class=["'][^"']*mb-4 font-medium text-base text-gray-500[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const author = clean(firstMatch(companyBlock ?? "", /<a[^>]*>([\s\S]*?)<\/a>/i)) || undefined;
    const location = clean(firstMatch(companyBlock ?? "", /<span[^>]*class=["'][^"']*block font-normal[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)) || undefined;
    const budget = clean(firstMatch(block, /<p class=["'][^"']*text-gray-800 text-lg[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)) || undefined;

    if (!id || !title || !href) {
      continue;
    }

    jobs.push({
      id,
      title,
      url: absoluteUrl(href, baseUrl),
      body: blockTextAfterDate(block) ?? title,
      author,
      location,
      budget,
      dateLabel: clean(dateLabel),
      postedAt: date.postedAt,
      postedAtKnown: date.known
    });
  }

  return jobs;
}

function isRelevant(job: Rabota1000Job): boolean {
  const text = `${job.title}\n${job.body}`;

  if (!directRetouchPattern.test(text)) {
    return false;
  }

  return titleRetouchPattern.test(job.title) && !hardNoiseTitlePattern.test(job.title);
}

export function rabota1000JobToLead(job: Rabota1000Job, nowMs = Date.now()): RawLead | undefined {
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
    externalId: job.id,
    title: job.title,
    body: body || job.title,
    url: job.url,
    author: job.author,
    budget: job.budget,
    postedAt: job.postedAt,
    languageHint: "ru",
    metadata: {
      source: "rabota1000",
      postedAtKnown: job.postedAtKnown,
      location: job.location ?? null
    }
  };

  return scoreLead(lead).score >= 30 ? lead : undefined;
}

export const rabota1000Connector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Rabota1000 retoucher jobs",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичная выдача Rabota1000 `/russia/retusher?sort=date` с карточками вакансий и датами",
    notes:
      "RU aggregator слой без API-ключа. Импортируем только прямые вакансии ретушера/обработки фото; продавцов, видео и общий маркетинг отсекаем."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const nowMs = Date.now();
    const leads = new Map<string, RawLead>();

    for (const url of searchUrls) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(20_000),
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Rabota1000 ${response.status}`);
      }

      for (const job of parseRabota1000Jobs(await response.text(), nowMs)) {
        const lead = rabota1000JobToLead(job, nowMs);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
