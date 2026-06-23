import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { absoluteUrl, decodeHtml, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

export type AvitoCard = {
  id: string;
  title: string;
  url: string;
  listBody?: string;
  budget?: string;
  location?: string;
  params?: string;
};

export type AvitoDetail = {
  title?: string;
  body?: string;
  postedAt: string;
  postedAtKnown: boolean;
  dateLabel?: string;
  author?: string;
  budget?: string;
  location?: string;
};

type GoogleJobPosting = {
  title?: string;
  description?: string;
  datePosted?: string;
  hiringOrganization?: {
    name?: string;
  };
  baseSalary?: {
    currency?: string;
    value?:
      | {
          minValue?: number;
          maxValue?: number;
          value?: number | null;
          unitText?: string;
        }
      | number;
  };
  jobLocation?:
    | {
        address?: {
          addressLocality?: string;
          addressRegion?: string;
          addressCountry?: string;
          streetAddress?: string;
        };
      }
    | Array<{
        address?: {
          addressLocality?: string;
          addressRegion?: string;
          addressCountry?: string;
          streetAddress?: string;
        };
      }>;
};

const sourceId = "avito-retoucher-jobs";
const baseUrl = "https://www.avito.ru";
const searchUrl = "https://www.avito.ru/all/vakansii/tag/retusher";
const maxLeadAgeMs = 60 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 30 * 60 * 1000;
const detailFetchLimit = 12;
let lastFetchAt = 0;

const monthNumbers: Record<string, number> = {
  января: 0,
  янв: 0,
  "янв.": 0,
  февраля: 1,
  фев: 1,
  "фев.": 1,
  марта: 2,
  мар: 2,
  "мар.": 2,
  апреля: 3,
  апр: 3,
  "апр.": 3,
  мая: 4,
  май: 4,
  июня: 5,
  июн: 5,
  "июн.": 5,
  июля: 6,
  июл: 6,
  "июл.": 6,
  августа: 7,
  авг: 7,
  "авг.": 7,
  сентября: 8,
  сен: 8,
  сент: 8,
  "сент.": 8,
  октября: 9,
  окт: 9,
  "окт.": 9,
  ноября: 10,
  ноя: 10,
  "нояб.": 10,
  декабря: 11,
  дек: 11,
  "дек.": 11
};

const directRetouchPattern =
  /(?:ретуш|ретушер|обработк[аи]\s+фото|обработк[аи]\s+фотограф|обработка\s+изображ|реставрац[а-яё\s]+фото|цветокоррекц|photoshop|фотошоп|lightroom)/i;
const hardNoisePattern =
  /(?:памятник|ритуальн|гранит|гравир|гравер|станок|лазер|чпу|видеограф|видеооператор|вокал|продавец|администратор|курьер|водитель|оператор\s+call|мастер\s+маникюр)/i;
const softNoisePattern = /(?:фотограф на съем|фотограф на съём|нужен фотограф|репортажная съем|репортажная съём)/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function firstMatch(value: string | undefined, pattern: RegExp): string | undefined {
  return value?.match(pattern)?.[1];
}

function canonicalAvitoUrl(value: string): string {
  const url = new URL(value, baseUrl);
  url.search = "";
  url.hash = "";
  return url.toString();
}

function extractTaggedElement(block: string, marker: string): string | undefined {
  const match = block.match(new RegExp(`<[^>]+data-marker=["']${marker}["'][^>]*>[\\s\\S]*?<\\/[^>]+>`, "i"));
  return match?.[0];
}

function extractMetaDescription(block: string): string | undefined {
  const match =
    block.match(/<meta[^>]+itemProp=["']description["'][^>]+content=["']([^"']*)["'][^>]*\/?>/i) ??
    block.match(/<meta[^>]+content=["']([^"']*)["'][^>]+itemProp=["']description["'][^>]*\/?>/i);
  return match ? decodeHtml(match[1]) : undefined;
}

export function parseAvitoCards(html: string): AvitoCard[] {
  const cards: AvitoCard[] = [];
  const cardPattern = /<div\s+data-marker=["']item["'][^>]+data-item-id=["']([^"']+)["'][\s\S]*?(?=<div\s+data-marker=["']item["'][^>]+data-item-id=["']|<\/body>|$)/gi;

  for (const match of html.matchAll(cardPattern)) {
    const block = match[0];
    const titleAnchor = extractTaggedElement(block, "item-title");
    const href = firstMatch(titleAnchor, /href=["']([^"']+)["']/i);
    const title = clean(titleAnchor);

    if (!title || !href) {
      continue;
    }

    const id = match[1];
    const budget = clean(extractTaggedElement(block, "item-price-value")) || undefined;
    const location = clean(extractTaggedElement(block, "item-location")) || undefined;
    const params = clean(extractTaggedElement(block, "item-specific-params")) || undefined;
    const listBody = clean(extractMetaDescription(block)) || undefined;

    cards.push({
      id,
      title,
      url: canonicalAvitoUrl(absoluteUrl(href, baseUrl)),
      listBody,
      budget,
      location,
      params
    });
  }

  return cards;
}

function isRelevantText(title: string, body?: string): boolean {
  const text = `${title}\n${body ?? ""}`;

  if (!directRetouchPattern.test(text)) {
    return false;
  }

  if (hardNoisePattern.test(text) || softNoisePattern.test(text)) {
    return false;
  }

  return true;
}

function parseDateOnly(value: string): string | undefined {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) {
    return undefined;
  }

  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12).toISOString();
}

export function avitoDateToIso(label: string | undefined, nowMs = Date.now()): { postedAt: string; known: boolean } {
  const now = new Date(nowMs);
  const text = clean(label).toLowerCase().replace(/^·\s*/, "").trim();
  const time = text.match(/(\d{1,2}):(\d{2})/);
  const hour = time ? Number(time[1]) : 12;
  const minute = time ? Number(time[2]) : 0;

  if (!text) {
    return { postedAt: now.toISOString(), known: false };
  }

  if (text.includes("сегодня")) {
    return {
      postedAt: new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute).toISOString(),
      known: true
    };
  }

  if (text.includes("вчера")) {
    return {
      postedAt: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, hour, minute).toISOString(),
      known: true
    };
  }

  const match = text.match(/(\d{1,2})\s+([а-яё.]+)(?:\s+(\d{4}))?(?:\s+в\s+\d{1,2}:\d{2})?/i);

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
  let date = new Date(year, month, day, hour, minute);

  if (!explicitYear && date.getTime() - nowMs > 24 * 60 * 60 * 1000) {
    year -= 1;
    date = new Date(year, month, day, hour, minute);
  }

  return { postedAt: date.toISOString(), known: true };
}

function isFresh(postedAt: string, nowMs: number): boolean {
  const parsed = Date.parse(postedAt);
  return Number.isFinite(parsed) && nowMs - parsed <= maxLeadAgeMs && parsed - nowMs <= 24 * 60 * 60 * 1000;
}

function extractBalancedObject(text: string, keyword: string): string | undefined {
  const keywordIndex = text.indexOf(keyword);

  if (keywordIndex < 0) {
    return undefined;
  }

  const start = text.indexOf("{", keywordIndex);

  if (start < 0) {
    return undefined;
  }

  let depth = 0;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (char === "{") {
      depth += 1;
    }

    if (char === "}") {
      depth -= 1;

      if (depth === 0) {
        return text.slice(start, index + 1);
      }
    }
  }

  return undefined;
}

function parseEscapedJsonObject<T>(raw: string | undefined): T | undefined {
  if (!raw) {
    return undefined;
  }

  for (const candidate of [raw, raw.replace(/\\"/g, '"')]) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      continue;
    }
  }

  return undefined;
}

function parseGoogleJobPosting(html: string): GoogleJobPosting | undefined {
  return parseEscapedJsonObject<GoogleJobPosting>(
    extractBalancedObject(html, "googleJobPosting") ?? extractBalancedObject(html, '\\"googleJobPosting\\"')
  );
}

function parseGoogleDate(value: string | undefined, nowMs: number): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date(nowMs).toISOString(), known: false };
  }

  const dateOnly = parseDateOnly(value);

  if (dateOnly) {
    return { postedAt: dateOnly, known: true };
  }

  const parsed = Date.parse(value);

  if (Number.isFinite(parsed)) {
    return { postedAt: new Date(parsed).toISOString(), known: true };
  }

  return { postedAt: new Date(nowMs).toISOString(), known: false };
}

function salaryToBudget(posting: GoogleJobPosting): string | undefined {
  const salary = posting.baseSalary;
  const value = salary?.value;

  if (!salary || value === undefined || typeof value === "number") {
    return undefined;
  }

  const currency = salary.currency ?? "RUB";
  const unit = value.unitText ? `/${value.unitText.toLowerCase()}` : "";

  if (value.minValue && value.maxValue) {
    return `${value.minValue}-${value.maxValue} ${currency}${unit}`;
  }

  if (value.minValue) {
    return `от ${value.minValue} ${currency}${unit}`;
  }

  if (value.value) {
    return `${value.value} ${currency}${unit}`;
  }

  return undefined;
}

function locationToText(posting: GoogleJobPosting): string | undefined {
  const location = Array.isArray(posting.jobLocation) ? posting.jobLocation[0] : posting.jobLocation;
  const address = location?.address;

  if (!address) {
    return undefined;
  }

  return [address.addressLocality, address.addressRegion, address.addressCountry].filter(Boolean).join(", ") || undefined;
}

function parseDetailDescription(html: string): string | undefined {
  const match =
    html.match(/<div[^>]+data-marker=["']item-view\/item-description["'][^>]*>([\s\S]*?)<\/div><\/div><script/i) ??
    html.match(/<div[^>]+data-marker=["']item-view\/item-description["'][^>]*>([\s\S]*?)<\/div>/i);
  return clean(match?.[1]) || undefined;
}

function parseDetailDateLabel(html: string): string | undefined {
  return clean(firstMatch(html, /<span[^>]+data-marker=["']item-view\/item-date["'][^>]*>([\s\S]*?)<\/span>/i)) || undefined;
}

export function parseAvitoDetail(html: string, nowMs = Date.now()): AvitoDetail {
  const posting = parseGoogleJobPosting(html);
  const dateLabel = parseDetailDateLabel(html);
  const fallbackDate = avitoDateToIso(dateLabel, nowMs);
  const googleDate = parseGoogleDate(posting?.datePosted, nowMs);
  const date = googleDate.known ? googleDate : fallbackDate;

  return {
    title: clean(posting?.title) || undefined,
    body: clean(posting?.description) || parseDetailDescription(html),
    postedAt: date.postedAt,
    postedAtKnown: date.known,
    dateLabel,
    author: clean(posting?.hiringOrganization?.name) || undefined,
    budget: posting ? salaryToBudget(posting) : undefined,
    location: posting ? locationToText(posting) : undefined
  };
}

export function avitoCardToLead(card: AvitoCard, detail: AvitoDetail | undefined, nowMs = Date.now()): RawLead | undefined {
  const title = card.title || clean(detail?.title);
  const body = clean(detail?.body) || card.listBody || title;
  const date = detail ?? { postedAt: new Date(nowMs).toISOString(), postedAtKnown: false };

  if (!date.postedAtKnown || !isFresh(date.postedAt, nowMs) || !isRelevantText(title, `${body}\n${card.params ?? ""}`)) {
    return undefined;
  }

  const budget = card.budget ?? detail?.budget;
  const location = card.location ?? detail?.location;
  const lead: RawLead = {
    sourceId,
    externalId: card.id,
    title,
    body: [
      body,
      detail?.author ? `Компания: ${detail.author}` : undefined,
      location ? `Локация: ${location}` : undefined,
      card.params ? `Условия: ${card.params}` : undefined,
      budget ? `Зарплата: ${budget}` : undefined
    ]
      .filter(Boolean)
      .join("\n"),
    url: card.url,
    author: detail?.author,
    budget,
    postedAt: date.postedAt,
    languageHint: "ru",
    metadata: {
      source: "avito",
      postedAtKnown: date.postedAtKnown,
      dateLabel: detail?.dateLabel ?? null,
      location: location ?? null
    }
  };

  return scoreLead(lead).score >= 30 ? lead : undefined;
}

export const avitoConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Avito retoucher jobs",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичная выдача Avito `/all/vakansii/tag/retusher` + detail-страницы с датой публикации",
    notes:
      "No-key RU job-board слой. Импортируем только свежие вакансии ретушера/обработки фото; памятники, ритуальные услуги, видео, продавцов и общую съемку отсекаем."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const nowMs = Date.now();
    const response = await fetch(searchUrl, {
      signal: AbortSignal.timeout(20_000),
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
      }
    });

    if (response.status === 429) {
      lastFetchAt = Date.now();
      return [];
    }

    if (!response.ok) {
      throw new Error(`Avito ${response.status}`);
    }

    const candidates = parseAvitoCards(await response.text())
      .filter((card) => isRelevantText(card.title, `${card.listBody ?? ""}\n${card.params ?? ""}`))
      .slice(0, detailFetchLimit);
    const leads = new Map<string, RawLead>();

    for (const card of candidates) {
      const detailResponse = await fetch(card.url, {
        signal: AbortSignal.timeout(20_000),
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
        }
      });

      if (!detailResponse.ok) {
        continue;
      }

      const lead = avitoCardToLead(card, parseAvitoDetail(await detailResponse.text(), nowMs), nowMs);

      if (lead) {
        leads.set(lead.externalId, lead);
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
