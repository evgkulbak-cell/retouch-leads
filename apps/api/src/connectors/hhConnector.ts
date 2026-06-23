import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

export type HhSearchVacancy = {
  vacancyId?: number | string;
  id?: number | string;
  name?: string;
  company?: {
    name?: string;
    visibleName?: string;
  };
  compensation?: {
    from?: number;
    to?: number;
    currencyCode?: string;
    gross?: boolean;
    noCompensation?: boolean;
  };
  publicationTime?: {
    "@timestamp"?: number;
    $?: string;
  };
  creationTime?: string;
  area?: {
    name?: string;
  };
  links?: {
    desktop?: string;
  };
  snippet?: {
    requirement?: string;
    responsibility?: string;
  };
  description?: string;
  "@workSchedule"?: string;
  workSchedule?: string;
  displayHost?: string;
};

type HhLeadOptions = {
  sourceId: string;
  source: string;
  fallbackHost: string;
};

const sourceId = "hh-vacancies";
const queries = ["ретушер", "фотограф ретушер", "дизайнер ретушер", "обработка фото", "photoshop ретушь"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 30 * 60 * 1000;
let lastFetchAt = 0;

const directPattern =
  /(?:ретуш|ретушер|ретушёр|обработк[аи]\s+(?:фото|фотограф|изображ)|реставрац[а-яё\s]+фото|цветокоррекц|photoshop|фотошоп)/i;
const directTitlePattern =
  /(?:ретуш|ретушер|ретушёр|обработк[аи]\s+(?:фото|фотограф|изображ)|фотограф[\s-]*ретуш|дизайнер[\s-]*ретуш|photoshop|фотошоп)/i;
const hardNoiseTitlePattern =
  /(?:видеограф|видео|оператор|продавец|курьер|менеджер|администратор|smm|маркетолог|копирайтер|контент-менеджер|content manager)/i;
const disqualifyingTitlePattern =
  /(?:ретушер[\s-]*продавец|продавец[\s-]*ретушер|детск(?:ий|ом)\s+парк|торгов(?:ый|ом)\s+зал|(?:^|[\s/,-])тц(?:$|[\s/,-])|ai[\s-]*визуализатор|ии[\s-]*визуализатор|нейросет|контент[\s-]*менеджер|маркетплейс|wildberries|\bwb\b|ozon|карточк[аи]\s+товар)/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(vacancy: HhSearchVacancy): { postedAt: string; known: boolean } {
  const value =
    vacancy.publicationTime?.$ ??
    vacancy.creationTime ??
    (typeof vacancy.publicationTime?.["@timestamp"] === "number"
      ? new Date(vacancy.publicationTime["@timestamp"] * 1000).toISOString()
      : undefined);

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

function salaryToString(vacancy: HhSearchVacancy): string | undefined {
  const salary = vacancy.compensation;

  if (!salary || salary.noCompensation || (!salary.from && !salary.to)) {
    return undefined;
  }

  const range = salary.from && salary.to ? `${salary.from}-${salary.to}` : salary.from ? `от ${salary.from}` : `до ${salary.to}`;
  const gross = salary.gross ? " gross" : "";
  return `${range} ${salary.currencyCode ?? "RUR"}${gross}`;
}

function parseJsonArrayAt(text: string, start: number): unknown[] | undefined {
  let depth = 0;
  let inString = false;
  let escape = false;
  let end = -1;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (escape) {
      escape = false;
      continue;
    }

    if (char === "\\") {
      escape = inString;
      continue;
    }

    if (char === '"') {
      inString = !inString;
      continue;
    }

    if (inString) {
      continue;
    }

    if (char === "[") {
      depth += 1;
    } else if (char === "]") {
      depth -= 1;

      if (depth === 0) {
        end = index + 1;
        break;
      }
    }
  }

  if (end === -1) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(text.slice(start, end)) as unknown;
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function isHhSearchVacancy(value: unknown): value is HhSearchVacancy {
  return Boolean(
    value &&
      typeof value === "object" &&
      (typeof (value as HhSearchVacancy).name === "string" || (value as HhSearchVacancy).vacancyId !== undefined)
  );
}

export function extractHhSearchVacancies(html: string): HhSearchVacancy[] {
  const vacancies = new Map<string, HhSearchVacancy>();
  let offset = 0;

  while (offset < html.length) {
    const marker = html.indexOf('"vacancies"', offset);

    if (marker === -1) {
      break;
    }

    const arrayStart = html.indexOf("[", marker);

    if (arrayStart === -1) {
      break;
    }

    const parsed = parseJsonArrayAt(html, arrayStart);

    if (parsed) {
      for (const item of parsed.filter(isHhSearchVacancy)) {
        const key = String(item.vacancyId ?? item.id ?? item.links?.desktop ?? item.name);
        vacancies.set(key, item);
      }
    }

    offset = arrayStart + 1;
  }

  return [...vacancies.values()];
}

function isRelevant(vacancy: HhSearchVacancy): boolean {
  const title = clean(vacancy.name);
  const body = clean([vacancy.snippet?.requirement, vacancy.snippet?.responsibility, vacancy.description].filter(Boolean).join("\n"));
  const text = `${title}\n${body}`;

  if (!title || !directPattern.test(text)) {
    return false;
  }

  if (disqualifyingTitlePattern.test(title)) {
    return false;
  }

  if (hardNoiseTitlePattern.test(title) && !directTitlePattern.test(title)) {
    return false;
  }

  return directTitlePattern.test(title) || /ретуш|ретушер|ретушёр|обработк[аи]\s+(?:фото|фотограф|изображ)|photoshop|фотошоп/i.test(body);
}

export function hhSearchVacancyToLead(vacancy: HhSearchVacancy, options: HhLeadOptions): RawLead | undefined {
  const id = String(vacancy.vacancyId ?? vacancy.id ?? "");
  const title = clean(vacancy.name);
  const date = parseDate(vacancy);

  if (!id || !title || !date.known || !isFresh(date.postedAt) || !isRelevant(vacancy)) {
    return undefined;
  }

  const author = clean(vacancy.company?.visibleName ?? vacancy.company?.name);
  const budget = salaryToString(vacancy);
  const area = clean(vacancy.area?.name);
  const schedule = clean(vacancy["@workSchedule"] ?? vacancy.workSchedule);
  const body = [
    clean([vacancy.snippet?.requirement, vacancy.snippet?.responsibility, vacancy.description].filter(Boolean).join("\n")),
    author ? `Компания: ${author}` : undefined,
    area ? `Локация: ${area}` : undefined,
    budget ? `Зарплата: ${budget}` : undefined,
    schedule ? `График: ${schedule}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId: options.sourceId,
    externalId: id,
    title,
    body: body || title,
    url: vacancy.links?.desktop ?? `https://${options.fallbackHost}/vacancy/${id}`,
    author: author || undefined,
    budget,
    postedAt: date.postedAt,
    languageHint: "ru",
    metadata: {
      source: options.source,
      postedAtKnown: date.known,
      displayHost: vacancy.displayHost ?? null
    }
  };

  return scoreLead(lead).score >= 30 ? lead : undefined;
}

function queryUrl(query: string): string {
  const url = new URL("https://hh.ru/search/vacancy");
  url.searchParams.set("text", query);
  url.searchParams.set("search_field", "name");
  url.searchParams.set("period", "30");
  url.searchParams.set("order_by", "publication_time");
  return url.toString();
}

export const hhConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "HH retoucher vacancies",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичная SSR-выдача HH.ru по ретушерским вакансиям с embedded vacancy JSON",
    notes:
      "API из текущей среды возвращал 403, поэтому используем публичную поисковую выдачу HH с точными title-запросами, датами publicationTime и строгой фильтрацией ретуши."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const leads = new Map<string, RawLead>();

    for (const query of queries) {
      const response = await fetch(queryUrl(query), {
        signal: AbortSignal.timeout(20_000),
        headers: {
          Accept: "text/html",
          "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`HH search ${response.status}`);
      }

      for (const vacancy of extractHhSearchVacancies(await response.text())) {
        const lead = hhSearchVacancyToLead(vacancy, { sourceId, source: "hh", fallbackHost: "hh.ru" });

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    lastFetchAt = Date.now();
    return [...leads.values()];
  }
};
