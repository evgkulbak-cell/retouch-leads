import type { RawLead } from "../types.js";
import { absoluteUrl, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

const sourceUrl = "https://www.kadrof.ru/work/cat43";
const maxProjectAgeMs = 120 * 24 * 60 * 60 * 1000;

const months: Record<string, number> = {
  "01": 0,
  "02": 1,
  "03": 2,
  "04": 3,
  "05": 4,
  "06": 5,
  "07": 6,
  "08": 7,
  "09": 8,
  "10": 9,
  "11": 10,
  "12": 11
};

function parseDate(value: string): string | undefined {
  const match = value.match(/(\d{2})\.(\d{2})\.(\d{4})\s+в\s+(\d{2}):(\d{2})/);

  if (!match) {
    return undefined;
  }

  const [, day, month, year, hour, minute] = match;
  const monthIndex = months[month];

  if (monthIndex === undefined) {
    return undefined;
  }

  return new Date(Number(year), monthIndex, Number(day), Number(hour), Number(minute)).toISOString();
}

function isFreshDate(value?: string): boolean {
  if (!value) {
    return true;
  }

  return Date.now() - new Date(value).getTime() <= maxProjectAgeMs;
}

function externalId(url: string): string {
  return url.match(/\/work\/(\d+)/)?.[1] ?? url;
}

function projectCards(html: string): RawLead[] {
  const leads: RawLead[] = [];

  for (const card of html.split(/<div class="post project-list">/).slice(1)) {
    const date = parseDate(htmlToText(card.match(/<div class="date">([\s\S]*?)<\/div>/i)?.[1] ?? ""));
    const link = card.match(/<h6><a href="([^"]+)">([\s\S]*?)<\/a><\/h6>/i);

    if (!link || !isFreshDate(date)) {
      continue;
    }

    const url = absoluteUrl(link[1], "https://www.kadrof.ru/");
    const title = htmlToText(link[2]);
    const bodyBlock = card.split(/<div class="project-info">/i)[0].replace(/[\s\S]*?<div class="clear"><\/div>/i, "");
    const body = htmlToText(bodyBlock) || title;
    const budget = htmlToText(card.match(/<div class="budget">([\s\S]*?)<\/div>/i)?.[1] ?? "");
    const author = htmlToText(card.match(/<div class="poster">([\s\S]*?)<\/div>/i)?.[1] ?? "");

    leads.push({
      sourceId: "kadrof-photo-retouch",
      externalId: externalId(url),
      title,
      body,
      url,
      author: author || undefined,
      budget: budget || undefined,
      postedAt: date ?? new Date().toISOString(),
      languageHint: "ru",
      metadata: {
        source: "kadrof",
        postedAtKnown: Boolean(date),
        category: "cat43"
      }
    });
  }

  return leads;
}

export const kadrofConnector: LeadConnector = {
  source: {
    id: "kadrof-photo-retouch",
    title: "Kadrof photography and retouch jobs",
    kind: "marketplace",
    languages: ["ru"],
    enabled: true,
    method: "Публичная категория Kadrof «Фотография, ретушь»",
    notes: "Редкая доска вакансий/проектов для фотографов и ретушеров; импортируем только свежие карточки."
  },
  async collect() {
    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`Kadrof ${response.status}`);
    }

    return projectCards(await response.text());
  }
};
