import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type TrudvsemVacancy = {
  id?: string;
  "job-name"?: string;
  duty?: string;
  qualification?: string;
  salary?: string;
  salary_min?: number;
  salary_max?: number;
  currency?: string;
  "creation-date"?: string;
  date_modify?: string;
  hireDate?: string;
  vac_url?: string;
  region?: {
    name?: string;
  };
  company?: {
    name?: string;
  };
  requirement?: {
    qualification?: string;
    education?: string;
    experience?: number;
  };
  requirements?: {
    requirement?: Array<{ qualification?: string }>;
  };
};

type TrudvsemResponse = {
  results?: {
    vacancies?: Array<{ vacancy?: TrudvsemVacancy }>;
  };
};

const sourceId = "trudvsem-retouch-jobs";
const queries = ["ретушь", "ретушер", "обработка фото", "обработка фотографий"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 30 * 60 * 1000;
let lastFetchAt = 0;

const directPattern =
  /(?:ретуш|ретушер|обработк[аи]\s+фото|обработк[аи]\s+фотограф|реставрац[а-яё\s]+фото|цветокоррекц|photoshop|фотошоп)/i;
const photoContextPattern = /(?:фото|фотограф|изображен|картин|снимк|полиграф|печати|дизайн|макет)/i;
const hardNoisePattern =
  /(?:3d|3д|архитектурн[а-яё\s]+визуализац|видео|видеограф|вокал|чертеж|фотокорреспондент|репортажн[а-яё\s]+съ[её]м)/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: string): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00+03:00` : value;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function requirementText(vacancy: TrudvsemVacancy): string {
  return [
    vacancy.qualification,
    vacancy.requirement?.qualification,
    vacancy.requirement?.education,
    ...(vacancy.requirements?.requirement ?? []).map((item) => item.qualification)
  ]
    .map(clean)
    .filter(Boolean)
    .join("\n");
}

function isRelevant(vacancy: TrudvsemVacancy): boolean {
  const title = clean(vacancy["job-name"]);
  const body = [clean(vacancy.duty), requirementText(vacancy)].join("\n");
  const text = `${title}\n${body}`;

  if (!title || !directPattern.test(text) || hardNoisePattern.test(text)) {
    return false;
  }

  return /ретуш|ретушер/i.test(text) || photoContextPattern.test(text);
}

function budgetLabel(vacancy: TrudvsemVacancy): string | undefined {
  if (clean(vacancy.salary)) {
    return clean(vacancy.salary);
  }

  const min = vacancy.salary_min;
  const max = vacancy.salary_max;
  const currency = clean(vacancy.currency) || "RUB";

  if (typeof min === "number" && typeof max === "number" && min !== max) {
    return `${min}-${max} ${currency}`;
  }

  if (typeof min === "number") {
    return `от ${min} ${currency}`;
  }

  if (typeof max === "number") {
    return `до ${max} ${currency}`;
  }

  return undefined;
}

export function trudvsemVacancyToLead(vacancy: TrudvsemVacancy): RawLead | undefined {
  const title = clean(vacancy["job-name"]);
  const date = parseDate(vacancy["creation-date"] ?? vacancy.date_modify ?? vacancy.hireDate);

  if (!vacancy.id || !title || !isFresh(date.postedAt) || !isRelevant(vacancy)) {
    return undefined;
  }

  const region = clean(vacancy.region?.name);
  const company = clean(vacancy.company?.name);
  const budget = budgetLabel(vacancy);
  const body = [
    clean(vacancy.duty),
    requirementText(vacancy),
    company ? `Компания: ${company}` : undefined,
    region ? `Регион: ${region}` : undefined,
    budget ? `Зарплата: ${budget}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: vacancy.id,
    title,
    body: body || title,
    url: vacancy.vac_url,
    author: company || undefined,
    budget,
    postedAt: date.postedAt,
    languageHint: "ru",
    metadata: {
      source: "trudvsem",
      postedAtKnown: date.known,
      region: region || null
    }
  };

  return scoreLead(lead).score >= 30 ? lead : undefined;
}

async function fetchVacancies(query: string): Promise<TrudvsemVacancy[]> {
  const url = new URL("https://opendata.trudvsem.ru/api/v1/vacancies");
  url.searchParams.set("text", query);
  url.searchParams.set("limit", "50");

  const response = await fetch(url, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: "application/json",
      "User-Agent": "retouch-leads/0.1"
    }
  });

  if (!response.ok) {
    throw new Error(`Trudvsem ${response.status}`);
  }

  const payload = (await response.json()) as TrudvsemResponse;
  return (payload.results?.vacancies ?? []).map((item) => item.vacancy).filter((item): item is TrudvsemVacancy => Boolean(item));
}

export const trudvsemConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Trudvsem retouch jobs",
    kind: "official_api",
    languages: ["ru"],
    enabled: true,
    method: "Официальный публичный JSON API Trudvsem по запросам ретушь/ретушер/обработка фото",
    notes:
      "Государственная база вакансий без ключа. Импортируем только свежие вакансии с прямыми сигналами ретуши, обработки фото, реставрации фото или Photoshop."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      for (const vacancy of await fetchVacancies(query)) {
        const lead = trudvsemVacancyToLead(vacancy);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
