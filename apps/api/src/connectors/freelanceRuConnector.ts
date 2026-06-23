import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

const queries = [
  "ретушь",
  "ретушер",
  "ретушь фото",
  "обработка фото",
  "обработка фотографий",
  "фотошоп",
  "цветокоррекция",
  "предметная ретушь"
];

const urls = [
  "https://freelance.ru/task",
  ...queries.map((query) => {
    const url = new URL("https://freelance.ru/task");
    url.searchParams.set("q", query);
    return url.toString();
  })
];

function taskCards(html: string): Array<{
  url: string;
  title: string;
  body?: string;
  budget?: string;
  deadline?: string;
  postedAt?: string;
}> {
  return [...html.matchAll(/<article class=["']task-card[\s\S]*?<\/article>/gi)]
    .map((match) => {
      const card = match[0];
      const link = card.match(
        /<a class=["']task-card__title-link["'][^>]*href=["'](\/task\/view\/\d+)["'][^>]*>([\s\S]*?)<\/a>/i
      );

      if (!link) {
        return undefined;
      }

      return {
        url: absoluteUrl(link[1], "https://freelance.ru"),
        title: htmlToText(link[2]),
        body: extractFirst(card, /<p class=["']task-card__desc["']>([\s\S]*?)<\/p>/i),
        budget: cleanBudget(
          extractFirst(
            card,
            /<div class=["']task-card__budget(?:\s+task-card__budget--soft)?["']>([\s\S]*?)<\/div>/i
          )
        ),
        deadline: extractFirst(card, /<div class=["']task-card__meta-rows["']>[\s\S]*?<span>([\s\S]*?)<\/span>/i),
        postedAt: parsePublishedAt(card)
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item?.title));
}

function externalId(url: string): string {
  return url.match(/\/task\/view\/(\d+)/)?.[1] ?? url;
}

function parsePublishedAt(html: string): string | undefined {
  const match = html.match(/task-card__foot-item["'][^>]*title=["'](\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})["']/);

  if (!match) {
    return undefined;
  }

  const [, day, month, year, hour, minute] = match;
  return new Date(`${year}-${month}-${day}T${hour}:${minute}:00+03:00`).toISOString();
}

function extractFirst(html: string, pattern: RegExp): string | undefined {
  const match = html.match(pattern);
  return match ? htmlToText(match[1]) : undefined;
}

function cleanBudget(value?: string): string | undefined {
  if (!value || /обсуждается/i.test(value)) {
    return undefined;
  }

  return value.replace(/\s+/g, " ").trim();
}

async function fetchHtml(url: string): Promise<string> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      "User-Agent": "retouch-leads/0.1"
    }
  });

  if (!response.ok) {
    throw new Error(`Freelance.ru ${response.status}`);
  }

  return response.text();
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

export const freelanceRuConnector: LeadConnector = {
  source: {
    id: "freelance-ru-projects",
    title: "Freelance.ru projects",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичный список и поиск заданий Freelance.ru",
    notes: "Собираем свежие задания, поисковые выдачи по ретуши/фото и фильтруем скорингом; ссылка ведет на страницу задания для отклика."
  },
  async collect() {
    const leads = new Map<string, RawLead>();
    const pages = await mapWithConcurrency(urls, 5, async (url) => fetchHtml(url).catch(() => ""));

    for (const html of pages) {
      for (const item of taskCards(html)) {
        const id = externalId(item.url);

        leads.set(id, {
          sourceId: "freelance-ru-projects",
          externalId: id,
          title: item.title,
          body: item.body ?? item.title,
          url: item.url,
          budget: item.budget,
          deadline: item.deadline,
          postedAt: item.postedAt ?? new Date().toISOString(),
          languageHint: "ru",
          metadata: {
            source: "freelance_ru",
            postedAtKnown: Boolean(item.postedAt)
          }
        });
      }
    }

    return [...leads.values()];
  }
};
