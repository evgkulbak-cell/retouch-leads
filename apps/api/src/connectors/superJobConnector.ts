import { scoreLead } from "../core/scoring.js";
import { projectEnv, projectEnvList } from "../config/projectEnv.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type SuperJobVacancy = {
  id?: number | string;
  profession?: string;
  link?: string;
  firm_name?: string;
  client?: {
    title?: string;
  };
  town?: {
    title?: string;
  };
  place_of_work?: {
    title?: string;
  };
  candidat?: string;
  date_published?: number;
  payment_from?: number;
  payment_to?: number;
  currency?: string;
};

type SuperJobResponse = {
  objects?: SuperJobVacancy[];
};

const defaultQueries = ["ретушер", "ретушь", "обработка фото", "фотограф ретушер", "дизайнер ретушер"];
const directRetouchPattern =
  /ретуш[её]р|ретуш[ьи]|обработк[а-я\s-]+(?:фото|фотограф|изображ)|цветокоррекц|photoshop|lightroom/i;
const noisePattern = /водитель|продавец|курьер|повар|охранник|менеджер\s+по\s+продаж|врач|медсестр|уборщик/i;
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 2 * 60 * 60 * 1000;
let lastFetchAt = 0;

function apiAppId(): string | undefined {
  return projectEnv("SUPERJOB_API_APP_ID");
}

function envList(name: string, fallback: string[]): string[] {
  return projectEnvList(name, fallback);
}

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: number): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const timestampMs = value > 1_000_000_000_000 ? value : value * 1000;
  const date = new Date(timestampMs);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function salaryToString(vacancy: SuperJobVacancy): string | undefined {
  const from = vacancy.payment_from;
  const to = vacancy.payment_to;

  if (!from && !to) {
    return undefined;
  }

  const range = from && to ? `${from}-${to}` : `${from ?? to}`;
  return `${range} ${vacancy.currency || "RUB"}`;
}

function isRelevant(vacancy: SuperJobVacancy): boolean {
  const text = [vacancy.profession, vacancy.candidat].filter(Boolean).join("\n");
  return directRetouchPattern.test(text) && !noisePattern.test(text);
}

export function superJobVacancyToLead(vacancy: SuperJobVacancy): RawLead | undefined {
  const date = parseDate(vacancy.date_published);
  const id = vacancy.id ? String(vacancy.id) : undefined;
  const title = clean(vacancy.profession);

  if (!id || !title || !vacancy.link || !isFresh(date.postedAt) || !isRelevant(vacancy)) {
    return undefined;
  }

  const location = vacancy.town?.title ?? vacancy.place_of_work?.title;
  const body = [
    clean(vacancy.candidat),
    location ? `Локация: ${clean(location)}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: "superjob-retoucher-jobs",
    externalId: id,
    title,
    body: body || title,
    url: vacancy.link,
    author: clean(vacancy.firm_name ?? vacancy.client?.title) || undefined,
    budget: salaryToString(vacancy),
    postedAt: date.postedAt,
    languageHint: "ru",
    metadata: {
      source: "superjob",
      postedAtKnown: date.known,
      location: location ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

function searchUrl(query: string): string {
  const url = new URL("https://api.superjob.ru/2.0/vacancies/");
  url.searchParams.set("keyword", query);
  url.searchParams.set("count", "40");
  url.searchParams.set("period", projectEnv("SUPERJOB_PERIOD") ?? "7");
  url.searchParams.set("order_field", "date");
  url.searchParams.set("order_direction", "desc");
  return url.toString();
}

export const superJobConnector: LeadConnector = {
  source: {
    id: "superjob-retoucher-jobs",
    title: "SuperJob retoucher jobs",
    kind: "official_api",
    languages: ["ru"],
    enabled: true,
    method: "Official SuperJob API /2.0/vacancies по retouch/photo keywords",
    notes:
      "Требует SUPERJOB_API_APP_ID. Берем только прямые вакансии ретушера/обработки фото с датой публикации; сайт не скрапим."
  },
  configuration() {
    return apiAppId()
      ? {
          status: "ready",
          message: `SUPERJOB_API_APP_ID configured for ${envList("SUPERJOB_QUERIES", defaultQueries).join(",")}`,
          requiredEnv: ["SUPERJOB_API_APP_ID"]
        }
      : {
          status: "waiting",
          message: "Set SUPERJOB_API_APP_ID to enable SuperJob API",
          requiredEnv: ["SUPERJOB_API_APP_ID"]
        };
  },
  async collect() {
    const appId = apiAppId();

    if (!appId || Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const query of envList("SUPERJOB_QUERIES", defaultQueries)) {
      const response = await fetch(searchUrl(query), {
        signal: AbortSignal.timeout(15_000),
        headers: {
          Accept: "application/json",
          "User-Agent": "retouch-leads/0.1",
          "X-Api-App-Id": appId
        }
      });

      if (!response.ok) {
        throw new Error(`SuperJob ${response.status}`);
      }

      const payload = (await response.json()) as SuperJobResponse;

      for (const vacancy of payload.objects ?? []) {
        const lead = superJobVacancyToLead(vacancy);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
