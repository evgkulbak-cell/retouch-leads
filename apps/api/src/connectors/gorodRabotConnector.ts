import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type GorodRabotListItem = {
  position?: number;
  url?: string;
  name?: string;
  description?: string;
};

type GorodRabotJob = GorodRabotListItem & {
  company?: string;
  salary?: string;
  sourceLabel?: string;
  dateLabel?: string;
};

const sourceId = "gorodrabot-retoucher-jobs";
const sourceUrl = "https://gorodrabot.ru/%D1%80%D0%B5%D1%82%D1%83%D1%88%D0%B5%D1%80";
const maxLeadAgeMs = 60 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 30 * 60 * 1000;
let lastFetchAt = 0;

const directPattern =
  /(?:ретуш|ретушер|обработк[аи]\s+фото|обработк[аи]\s+фотограф|реставрац[а-яё\s]+фото|цветокоррекц|photoshop|фотошоп)/i;
const noisePattern = /(?:видеограф|видео|вокал|продавец|курьер|водитель|оператор call|повар|уборщик)/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

export function parseGorodRabotRelativeDate(value?: string, nowMs = Date.now()): { postedAt: string; known: boolean } {
  const text = clean(value).toLowerCase();
  const now = new Date(nowMs);

  if (!text) {
    return { postedAt: new Date(nowMs).toISOString(), known: false };
  }

  if (text.includes("сегодня")) {
    return { postedAt: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).toISOString(), known: true };
  }

  if (text.includes("вчера")) {
    return { postedAt: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12).toISOString(), known: true };
  }

  const hours = text.match(/(\d+)\s+(?:час|часа|часов)\s+назад/);
  if (hours) {
    return { postedAt: new Date(nowMs - Number(hours[1]) * 60 * 60 * 1000).toISOString(), known: true };
  }

  if (text.includes("день назад")) {
    return { postedAt: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12).toISOString(), known: true };
  }

  const days = text.match(/(\d+)\s+(?:день|дня|дней)\s+назад/);
  if (days) {
    return {
      postedAt: new Date(now.getFullYear(), now.getMonth(), now.getDate() - Number(days[1]), 12).toISOString(),
      known: true
    };
  }

  return { postedAt: new Date(nowMs).toISOString(), known: false };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function isListItem(value: unknown): value is GorodRabotListItem {
  return Boolean(value && typeof value === "object" && typeof (value as GorodRabotListItem).url === "string");
}

function parseListItems(html: string): GorodRabotListItem[] {
  const items: GorodRabotListItem[] = [];

  for (const match of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(match[1].trim()) as { itemListElement?: unknown[] };
      const list = Array.isArray(parsed.itemListElement) ? parsed.itemListElement : [];
      items.push(...list.filter(isListItem));
    } catch {
      continue;
    }
  }

  return items;
}

function extractSnippetMeta(html: string): Map<string, Partial<GorodRabotJob>> {
  const meta = new Map<string, Partial<GorodRabotJob>>();

  for (const chunk of html.split(/<div class="vacancy snippet"/i).slice(1)) {
    const card = chunk.split(/<div class="vacancy snippet"/i)[0];
    const href = card.match(/<a class="snippet__title-link[^"]*" href="([^"]+)"/i)?.[1];

    if (!href) {
      continue;
    }

    const salary =
      clean(card.match(/<div class="snippet__salary-group">([\s\S]*?)<\/div>/i)?.[1]) ||
      clean(card.match(/<span class="snippet__salary[^"]*">([\s\S]*?)<\/span>/i)?.[1]);
    const company = clean(card.match(/snippet__meta-item_company[\s\S]*?<span class="snippet__meta-value">([\s\S]*?)<\/span>/i)?.[1]);
    const sourceBlock = clean(card.match(/<div class="snippet__source">([\s\S]*?)<\/div>/i)?.[1]);
    const dateLabel = sourceBlock.match(
      /(?:сегодня|вчера|\d+\s+(?:час|часа|часов)\s+назад|день назад|\d+\s+(?:день|дня|дней)\s+назад)/i
    )?.[0];
    const sourceLabel = sourceBlock.replace(dateLabel ?? "", "").trim();

    meta.set(href, {
      salary: salary || undefined,
      company: company || undefined,
      dateLabel: dateLabel || undefined,
      sourceLabel: sourceLabel || undefined
    });
  }

  return meta;
}

export function parseGorodRabotJobs(html: string): GorodRabotJob[] {
  const meta = extractSnippetMeta(html);
  return parseListItems(html).map((item) => ({
    ...item,
    ...meta.get(item.url ?? "")
  }));
}

function isRelevant(job: GorodRabotJob): boolean {
  const title = clean(job.name);
  const body = clean(job.description);
  const text = `${title}\n${body}`;

  if (!title || !directPattern.test(text)) {
    return false;
  }

  return !noisePattern.test(title) || /ретуш|ретушер/i.test(title);
}

export function gorodRabotJobToLead(job: GorodRabotJob): RawLead | undefined {
  const title = clean(job.name);
  const date = parseGorodRabotRelativeDate(job.dateLabel);

  if (!job.url || !title || !date.known || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    clean(job.description),
    job.company ? `Компания: ${job.company}` : undefined,
    job.salary ? `Зарплата: ${job.salary}` : undefined,
    job.sourceLabel ? `Источник: ${job.sourceLabel}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: job.url.match(/\/advert\/(\d+)/)?.[1] ?? job.url,
    title,
    body: body || title,
    url: job.url,
    author: job.company,
    budget: job.salary,
    postedAt: date.postedAt,
    languageHint: "ru",
    metadata: {
      source: "gorodrabot",
      postedAtKnown: date.known,
      dateLabel: job.dateLabel ?? null,
      sourceLabel: job.sourceLabel ?? null
    }
  };

  return scoreLead(lead).score >= 30 ? lead : undefined;
}

export const gorodRabotConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "GorodRabot retoucher jobs",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичная выдача GorodRabot по ретушерам: JSON-LD ListItem + карточки с относительными датами",
    notes:
      "Агрегатор вакансий с HeadHunter, Авито, Trudvsem и других площадок. Импортируем только свежие карточки с прямыми retouch/photo-processing сигналами."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        Accept: "text/html",
        "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`GorodRabot ${response.status}`);
    }

    lastFetchAt = Date.now();
    return parseGorodRabotJobs(await response.text())
      .map(gorodRabotJobToLead)
      .filter((lead): lead is RawLead => Boolean(lead));
  }
};
