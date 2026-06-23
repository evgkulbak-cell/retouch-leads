import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type RabotaJobPosting = {
  "@type"?: string;
  title?: string;
  url?: string;
  description?: string;
  datePosted?: string;
  hiringOrganization?: {
    name?: string;
  };
  jobLocation?: unknown;
  estimatedSalary?: {
    currency?: string;
    value?: {
      minValue?: number;
      maxValue?: number;
      value?: number;
      unitText?: string;
    };
  };
};

const sourceId = "rabota-ru-retoucher-jobs";
const queries = ["ретушер", "ретушь", "обработка фото", "обработка фотографий"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 30 * 60 * 1000;
let lastFetchAt = 0;

const directPattern =
  /(?:ретуш|ретушер|обработк[аи]\s+фото|обработк[аи]\s+фотограф|реставрац[а-яё\s]+фото|цветокоррекц|photoshop|фотошоп)/i;
const hardNoiseTitlePattern = /(?:видеограф|видео|оператор|продавец|курьер|менеджер|администратор|smm|маркетолог)/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: string): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function salaryLabel(job: RabotaJobPosting): string | undefined {
  const salary = job.estimatedSalary;
  const value = salary?.value;

  if (!value) {
    return undefined;
  }

  const currency = salary?.currency ?? "RUB";
  const unit = value.unitText ? `/${value.unitText.toLowerCase()}` : "";

  if (typeof value.minValue === "number" && typeof value.maxValue === "number") {
    return `${value.minValue}-${value.maxValue} ${currency}${unit}`;
  }

  if (typeof value.minValue === "number") {
    return `от ${value.minValue} ${currency}${unit}`;
  }

  if (typeof value.maxValue === "number") {
    return `до ${value.maxValue} ${currency}${unit}`;
  }

  if (typeof value.value === "number") {
    return `${value.value} ${currency}${unit}`;
  }

  return undefined;
}

function isJobPosting(value: unknown): value is RabotaJobPosting {
  return Boolean(value && typeof value === "object" && (value as RabotaJobPosting)["@type"] === "JobPosting");
}

export function parseRabotaJobPostings(html: string): RabotaJobPosting[] {
  const jobs: RabotaJobPosting[] = [];

  for (const match of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(match[1].trim()) as unknown;
      const values = Array.isArray(parsed) ? parsed : [parsed];
      jobs.push(...values.filter(isJobPosting));
    } catch {
      continue;
    }
  }

  return jobs;
}

function isRelevant(job: RabotaJobPosting): boolean {
  const title = clean(job.title);
  const body = clean(job.description);
  const text = `${title}\n${body}`;

  if (!title || !directPattern.test(text)) {
    return false;
  }

  return !hardNoiseTitlePattern.test(title) || /ретуш|ретушер/i.test(title);
}

export function rabotaJobToLead(job: RabotaJobPosting): RawLead | undefined {
  const title = clean(job.title);
  const date = parseDate(job.datePosted);

  if (!job.url || !title || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const author = clean(job.hiringOrganization?.name);
  const budget = salaryLabel(job);
  const body = [
    clean(job.description),
    author ? `Компания: ${author}` : undefined,
    budget ? `Зарплата: ${budget}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: job.url.match(/\/vacancy\/(\d+)/)?.[1] ?? job.url,
    title,
    body: body || title,
    url: job.url,
    author: author || undefined,
    budget,
    postedAt: date.postedAt,
    languageHint: "ru",
    metadata: {
      source: "rabota_ru",
      postedAtKnown: date.known
    }
  };

  return scoreLead(lead).score >= 30 ? lead : undefined;
}

function queryUrl(query: string): string {
  const url = new URL("https://www.rabota.ru/vacancy/");
  url.searchParams.set("query", query);
  return url.toString();
}

export const rabotaRuConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Rabota.ru retoucher jobs",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичный поиск Rabota.ru с JSON-LD JobPosting и датами публикации",
    notes:
      "Импортируем только свежие вакансии с прямыми сигналами ретуши/обработки фото; Rabota.ru отдает дату datePosted в JSON-LD."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      const response = await fetch(queryUrl(query), {
        signal: AbortSignal.timeout(15_000),
        headers: {
          Accept: "text/html",
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Rabota.ru ${response.status}`);
      }

      for (const job of parseRabotaJobPostings(await response.text())) {
        const lead = rabotaJobToLead(job);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
