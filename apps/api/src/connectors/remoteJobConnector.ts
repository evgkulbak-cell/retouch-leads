import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

const queries = [
  "ретушер",
  "ретушер фотографий",
  "ретушер обработка фото",
  "предметный фотограф ретушер",
  "дизайнер ретушер"
];

const urls = queries.map((query) => {
  const url = new URL("https://remote-job.ru/search");
  url.searchParams.set("search[query]", query);
  url.searchParams.set("search[searchType]", "vacancy");
  return url.toString();
});

const months: Record<string, number> = {
  января: 0,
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

export function parseRemoteJobDate(value: string): string | undefined {
  const match = value.match(/(\d{1,2})\s+([а-яё]+)\s+(\d{4})/i);

  if (!match) {
    return undefined;
  }

  const [, day, monthName, year] = match;
  const month = months[monthName.toLowerCase()];

  if (month === undefined) {
    return undefined;
  }

  const monthNumber = String(month + 1).padStart(2, "0");
  const dayNumber = String(Number(day)).padStart(2, "0");
  return new Date(`${year}-${monthNumber}-${dayNumber}T12:00:00+03:00`).toISOString();
}

function externalId(url: string): string {
  return url.match(/\/vacancy\/show\/(\d+)\//)?.[1] ?? url;
}

function extractDescription(card: string): string | undefined {
  const matches = [
    ...card.matchAll(/<div class=["']col-xs-12 col-sm-12 col-md-12 col-lg-12 text-left["']>([\s\S]*?)<\/div>/gi)
  ];
  const last = matches.at(-1);
  return last ? htmlToText(last[1]) : undefined;
}

function extractSalary(card: string): string | undefined {
  const match = card.match(/<h3>([\s\S]*?)<\/h3>/i);
  const salary = match ? htmlToText(match[1]).replace(/\s+/g, " ").trim() : undefined;
  return salary || undefined;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const currentIndex = index;
      index += 1;
      results[currentIndex] = await mapper(items[currentIndex]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

async function fetchVacancyDate(url: string): Promise<string | undefined> {
  if (!url) {
    return undefined;
  }

  let response: Response;

  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "retouch-leads/0.1"
      }
    });
  } catch {
    return undefined;
  }

  if (!response.ok) {
    return undefined;
  }

  return parseRemoteJobDate(htmlToText(await response.text()));
}

function vacancyCards(html: string): RawLead[] {
  const leads: RawLead[] = [];

  for (const card of html
    .split(/<div class=["']vacancy_item["']>/i)
    .slice(1)
    .map((chunk) => chunk.split(/<hr>/i)[0])) {
    const link = card.match(/<a[^>]*href=["'](\/vacancy\/show\/\d+\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);

    if (!link) {
      continue;
    }

    const url = absoluteUrl(link[1], "https://remote-job.ru");
    const title = htmlToText(link[2]);
    const date = parseRemoteJobDate(htmlToText(card));
    const body = extractDescription(card) ?? title;

    leads.push({
      sourceId: "remote-job-vacancies",
      externalId: externalId(url),
      title,
      body,
      url,
      budget: extractSalary(card),
      postedAt: date ?? new Date().toISOString(),
      languageHint: "ru",
      metadata: {
        source: "remote_job",
        type: "vacancy",
        postedAtKnown: Boolean(date)
      }
    });
  }

  return leads;
}

export const remoteJobConnector: LeadConnector = {
  source: {
    id: "remote-job-vacancies",
    title: "Remote-job vacancies",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичный поиск вакансий Remote-job.ru",
    notes: "Собираем открытые удаленные вакансии ретушеров; ссылка ведет на страницу вакансии для отклика."
  },
  async collect() {
    const leads = new Map<string, RawLead>();
    const searchErrors: string[] = [];
    let searchSuccesses = 0;

    for (const url of urls) {
      let response: Response;

      try {
        response = await fetch(url, {
          signal: AbortSignal.timeout(15_000),
          headers: {
            "User-Agent": "retouch-leads/0.1"
          }
        });
      } catch (error) {
        searchErrors.push(error instanceof Error ? error.message : String(error));
        continue;
      }

      if (!response.ok) {
        searchErrors.push(`Remote-job ${response.status}`);
        continue;
      }

      searchSuccesses += 1;

      for (const lead of vacancyCards(await response.text())) {
        leads.set(lead.externalId, lead);
      }
    }

    if (searchSuccesses === 0 && searchErrors.length > 0) {
      throw new Error(`Remote-job search failed: ${searchErrors.join("; ")}`);
    }

    const resolved = await mapWithConcurrency([...leads.values()], 5, async (lead) => {
      if (lead.metadata?.postedAtKnown !== false) {
        return lead;
      }

      const date = await fetchVacancyDate(lead.url ?? "");

      if (!date) {
        return lead;
      }

      return {
        ...lead,
        postedAt: date,
        metadata: {
          ...lead.metadata,
          postedAtKnown: true,
          dateSource: "detail"
        }
      };
    });

    leads.clear();

    for (const lead of resolved) {
      leads.set(lead.externalId, lead);
    }

    return [...leads.values()];
  }
};
