import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

const sourceUrl = "https://free-lance.ua/projects/retushirovaniekollazhi/";
const maxProjectAgeMs = 120 * 24 * 60 * 60 * 1000;

function parseDate(value: string): string | undefined {
  const match = value.match(/(\d{2})\.(\d{2})\.(\d{4})/);

  if (!match) {
    return undefined;
  }

  const [, day, month, year] = match;
  return new Date(`${year}-${month}-${day}T12:00:00+03:00`).toISOString();
}

function isFreshDate(value?: string): boolean {
  if (!value) {
    return true;
  }

  return Date.now() - new Date(value).getTime() <= maxProjectAgeMs;
}

function externalId(url: string): string {
  return url.match(/\/projects\/(\d+)-/)?.[1] ?? url;
}

function cleanBudget(value: string): string | undefined {
  const budget = htmlToText(value).replace(/&minus;|−/g, "").trim();
  return budget && !/^-$/.test(budget) ? budget : undefined;
}

function projectCards(html: string): RawLead[] {
  const leads: RawLead[] = [];

  for (const card of html.split(/<div class="list_item_project pie">/).slice(1)) {
    const date = parseDate(htmlToText(card.match(/Добавлено:\s*([\s\S]*?)<\/div>/i)?.[1] ?? ""));
    const link = card.match(/<a class="title" href="([^"]+)">([\s\S]*?)<\/a>/i);

    if (!link || !isFreshDate(date)) {
      continue;
    }

    const url = absoluteUrl(link[1], "https://free-lance.ua/");
    const title = htmlToText(link[2]);
    const body = htmlToText(card.match(/<p>([\s\S]*?)<\/p>/i)?.[1] ?? title);
    const budget = cleanBudget(card.match(/<div class="price">([\s\S]*?)<\/div>/i)?.[1] ?? "");
    const author = htmlToText(card.match(/Заказчик:\s*<a[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? "");

    leads.push({
      sourceId: "free-lance-ua-retouch",
      externalId: externalId(url),
      title,
      body,
      url,
      author: author || undefined,
      budget,
      postedAt: date ?? new Date().toISOString(),
      languageHint: "mixed",
      metadata: {
        source: "free_lance_ua",
        postedAtKnown: Boolean(date),
        category: "retushirovaniekollazhi"
      }
    });
  }

  return leads;
}

export const freeLanceUaConnector: LeadConnector = {
  source: {
    id: "free-lance-ua-retouch",
    title: "Free-lance.ua retouch projects",
    kind: "marketplace",
    languages: ["ru", "mixed"],
    enabled: true,
    method: "Публичная категория Free-lance.ua «Ретуширование/Коллажи»",
    notes:
      "Собираем свежие проекты из категории ретуши/коллажей. Перед реальным откликом нужно проверить правила площадки и доступный способ оплаты."
  },
  async collect() {
    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`Free-lance.ua ${response.status}`);
    }

    return projectCards(await response.text());
  }
};
