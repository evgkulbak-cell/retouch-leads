import type { RawLead } from "../types.js";
import { absoluteUrl, decodeHtml, htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type BuiltInCard = {
  id: string;
  title: string;
  url: string;
  company?: string;
  body: string;
  location?: string;
  workplace?: string;
  postedAt: string;
  postedAtKnown: boolean;
};

const baseUrl = "https://builtin.com";
const searchUrls = [
  "https://builtin.com/jobs/remote?search=photo%20retoucher",
  "https://builtin.com/jobs/remote?search=retoucher",
  "https://builtin.com/jobs/remote?search=photo%20editor"
];
const maxLeadAgeMs = 45 * 24 * 60 * 60 * 1000;
const retoucherTitlePattern = /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|retoucher)\b/i;
const photoEditorTitlePattern = /\b(?:photo\s+editor|image\s+editor|lightroom\s+editor)\b/i;
const supportingRetouchPattern =
  /\b(?:photo\s+retouch|retouching|photo\s+editing|image\s+editing|lightroom|capture\s+one|photoshop|color\s+correction|colour\s+correction|ecommerce\s+photos?|product\s+photos?|digital\s+imaging|post[-\s]?production)\b/i;
const hardNoisePattern =
  /\b(?:video|motion|animat|vfx|after\s+effects|premiere\s+pro|audio\s+post|compositing|ux|ui|product\s+designer|graphic\s+designer|visual\s+designer|brand\s+designer|web\s+designer|creative\s+director|copy\s+editor|content\s+editor|writer|photographer)\b/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function tagText(value: string, tag: string): string | undefined {
  const match = value.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? clean(match[1]) : undefined;
}

function extractAttribute(value: string, name: string): string | undefined {
  const match = value.match(new RegExp(`\\s${name}=["']([^"']+)["']`, "i"));
  return match ? decodeHtml(match[1]) : undefined;
}

function publishedDates(html: string): Map<string, string> {
  const result = new Map<string, string>();
  const match = html.match(/'jobs':\s*\[([\s\S]*?)\]\s*,\s*'filters'/);

  if (!match) {
    return result;
  }

  for (const item of match[1].matchAll(/\{\s*'id':(\d+),'published_date':'([^']+)'/g)) {
    result.set(item[1], new Date(`${item[2]}Z`).toISOString());
  }

  return result;
}

function cardBlocks(html: string): string[] {
  const blocks: string[] = [];
  const markerPattern = /<div id="job-card-(\d+)"/g;
  const matches = [...html.matchAll(markerPattern)];

  for (let index = 0; index < matches.length; index += 1) {
    const start = matches[index].index ?? 0;
    const end = matches[index + 1]?.index ?? html.indexOf('<div id="product-cta"', start);
    blocks.push(html.slice(start, end > start ? end : undefined));
  }

  return blocks;
}

function locationFromCard(card: string): string | undefined {
  const text = clean(card);
  const match = text.match(/\b(?:Remote|Hybrid|In-Office or Remote|On Site)\s+([^]+?)(?:\s+Mid level|\s+Senior|\s+Top Skills:|$)/i);
  return match?.[1]?.replace(/\s+/g, " ").trim();
}

function isFresh(value: string): boolean {
  return Date.now() - Date.parse(value) <= maxLeadAgeMs;
}

function isRelevant(title: string, body: string): boolean {
  const text = `${title}\n${body}`;

  if (hardNoisePattern.test(text)) {
    return false;
  }

  return retoucherTitlePattern.test(title) || (photoEditorTitlePattern.test(title) && supportingRetouchPattern.test(text));
}

function parseCards(html: string): BuiltInCard[] {
  const dates = publishedDates(html);
  const cards: BuiltInCard[] = [];

  for (const card of cardBlocks(html)) {
    const id = card.match(/id="job-card-(\d+)"/)?.[1];
    const titleLink = card.match(/<a\b[^>]*data-id="job-card-title"[^>]*>[\s\S]*?<\/a>/i)?.[0];
    const description = card.match(/<div class="fs-sm fw-regular mb-md text-gray-04">([\s\S]*?)<\/div>/i)?.[1];

    if (!id || !titleLink || !description) {
      continue;
    }

    const title = clean(titleLink);
    const url = extractAttribute(titleLink, "href");
    const company = tagText(card.match(/data-id="company-title"[\s\S]*?<\/a>/i)?.[0] ?? "", "span");
    const postedAt = dates.get(id) ?? new Date().toISOString();

    if (!url || !title || !isFresh(postedAt)) {
      continue;
    }

    cards.push({
      id,
      title,
      url: absoluteUrl(url, baseUrl),
      company,
      body: clean(description),
      location: locationFromCard(card),
      workplace: clean(card.match(/(?:Fully Remote|Hybrid|In-Office or Remote|On Site)/i)?.[0] ?? ""),
      postedAt,
      postedAtKnown: dates.has(id)
    });
  }

  return cards;
}

export function builtInCardToLead(card: BuiltInCard): RawLead | undefined {
  if (!isRelevant(card.title, card.body)) {
    return undefined;
  }

  return {
    sourceId: "builtin-photo-jobs",
    externalId: card.id,
    title: card.title,
    body: card.body,
    url: card.url,
    author: card.company,
    postedAt: card.postedAt,
    languageHint: "en",
    metadata: {
      source: "builtin",
      postedAtKnown: card.postedAtKnown,
      location: card.location ?? null,
      workplace: card.workplace || null
    }
  };
}

export const builtInConnector: LeadConnector = {
  source: {
    id: "builtin-photo-jobs",
    title: "Built In photo jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичная Built In remote jobs выдача с датами публикации и жестким фильтром retoucher/photo editor",
    notes:
      "EN remote job-board слой. Текущая mixed Video & Photo карточка отсекается; импортируются только прямые photo retoucher/editor роли без video/motion/UX/graphic шума."
  },
  async collect() {
    const leads = new Map<string, RawLead>();

    for (const url of searchUrls) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Built In ${response.status}`);
      }

      for (const card of parseCards(await response.text())) {
        const lead = builtInCardToLead(card);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
