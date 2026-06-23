import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

const sourceUrl = "https://www.peopleperhour.com/freelance-jobs/video-photography/image-editing";

function clean(value?: string): string {
  return htmlToText(value ?? "")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function externalId(url: string): string {
  return url.match(/-(\d+)$/)?.[1] ?? url;
}

function parseRelativeDate(value: string): { postedAt: string; known: boolean } {
  const normalized = value.toLowerCase();
  const now = Date.now();

  if (/minute/.test(normalized)) {
    const amount = Number(normalized.match(/\d+/)?.[0] ?? 1);
    return { postedAt: new Date(now - amount * 60 * 1000).toISOString(), known: true };
  }

  if (/hour/.test(normalized)) {
    const amount = Number(normalized.match(/\d+/)?.[0] ?? 1);
    return { postedAt: new Date(now - amount * 60 * 60 * 1000).toISOString(), known: true };
  }

  if (/day/.test(normalized)) {
    const amount = normalized.includes("a day") ? 1 : Number(normalized.match(/\d+/)?.[0] ?? 1);
    return { postedAt: new Date(now - amount * 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  if (/week/.test(normalized)) {
    const amount = normalized.includes("a week") ? 1 : Number(normalized.match(/\d+/)?.[0] ?? 1);
    return { postedAt: new Date(now - amount * 7 * 24 * 60 * 60 * 1000).toISOString(), known: true };
  }

  return { postedAt: new Date().toISOString(), known: false };
}

function projectCards(html: string): RawLead[] {
  const leads: RawLead[] = [];

  for (const card of html.split(/<li class="list__item/).slice(1).map((chunk) => `<li class="list__item${chunk}`)) {
    const link = card.match(/<a class="item__url[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);

    if (!link) {
      continue;
    }

    const url = link[1];
    const title = clean(link[2]);
    const body = clean(card.match(/<p class="item__desc[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? title);
    const budget = clean(card.match(/card__price[\s\S]*?<span>([^<]+)<\/span>/)?.[1]);
    const postedAgo = clean(card.match(/card__footer-left[\s\S]*?<span>([^<]+)<\/span>/)?.[1]);
    const date = parseRelativeDate(postedAgo);
    const proposals = Number(card.match(/<span class="u-mgl--1">(\d+)<!-- -->\s*<!-- -->proposals/)?.[1] ?? "");
    const author = clean(card.match(/card__username[^>]*>([\s\S]*?)<\/span>/)?.[1]);

    leads.push({
      sourceId: "peopleperhour-image-editing",
      externalId: externalId(url),
      title,
      body,
      url,
      author: author || undefined,
      budget: budget || undefined,
      postedAt: date.postedAt,
      languageHint: "en",
      metadata: {
        source: "peopleperhour",
        category: "image-editing",
        postedAtKnown: date.known,
        postedAgo: postedAgo || null,
        proposals: Number.isFinite(proposals) ? proposals : null
      }
    });
  }

  return leads;
}

export const peoplePerHourConnector: LeadConnector = {
  source: {
    id: "peopleperhour-image-editing",
    title: "PeoplePerHour image editing jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичная категория PeoplePerHour Image Editing",
    notes:
      "Собираем свежие EN-проекты из публичной выдачи Image Editing. Перед реальным откликом нужно проверить аккаунт, правила площадки и доступный payout."
  },
  async collect() {
    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`PeoplePerHour ${response.status}`);
    }

    return projectCards(await response.text());
  }
};
