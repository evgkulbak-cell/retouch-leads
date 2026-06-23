import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import { parseRssItems, type RssItem } from "./rss.js";
import type { LeadConnector } from "./types.js";

const feedUrl = "https://nodesk.co/remote-jobs/design/index.xml";
const maxLeadAgeMs = 180 * 24 * 60 * 60 * 1000;
const retoucherTitlePattern = /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|retoucher)\b/i;
const photoEditorTitlePattern = /\b(?:photo\s+editor|image\s+editor)\b/i;
const supportingRetouchPattern =
  /\b(?:photo\s+retouch|retouching|photo\s+editing|image\s+editing|post[-\s]?production|photoshop|lightroom|capture\s+one|color\s+correction|colour\s+correction|background\s+(?:cleanup|removal|clean-up)|product\s+photos?|ecommerce\s+photos?|digital\s+imaging)\b/i;
const hardNoisePattern =
  /\b(?:video|motion|animator|ux|ui|product\s+designer|graphic\s+designer|visual\s+designer|brand\s+designer|web\s+designer|design\s+engineer|creative\s+director|copy\s+editor|content\s+editor|writer|newsletter|photographer)\b/i;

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

function companyFromTitle(title: string): string | undefined {
  const match = title.match(/\s+at\s+(.+)$/i);
  return match?.[1]?.trim();
}

function roleFromTitle(title: string): string {
  return title.replace(/\s+at\s+.+$/i, "").replace(/\s+/g, " ").trim();
}

function isRelevant(title: string, body: string): boolean {
  const role = roleFromTitle(title);
  const text = `${role}\n${body}`;

  if (hardNoisePattern.test(text)) {
    return false;
  }

  return retoucherTitlePattern.test(role) || (photoEditorTitlePattern.test(role) && supportingRetouchPattern.test(text));
}

export function noDeskRssItemToLead(item: RssItem): RawLead | undefined {
  const title = clean(item.title);
  const body = clean(item.description ?? item.title);
  const date = parseDate(item.pubDate);

  if (!item.link || !title || !isFresh(date.postedAt) || !isRelevant(title, body)) {
    return undefined;
  }

  const lead: RawLead = {
    sourceId: "nodesk-photo-jobs",
    externalId: item.guid ?? item.link,
    title: roleFromTitle(title),
    body,
    url: item.link,
    author: companyFromTitle(title),
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "nodesk",
      postedAtKnown: date.known
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const noDeskConnector: LeadConnector = {
  source: {
    id: "nodesk-photo-jobs",
    title: "NoDesk photo jobs RSS",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичный NoDesk Design RSS с жестким фильтром photo/image retoucher/editor",
    notes:
      "EN remote job-board слой. RSS широкий, поэтому импортируем только прямые retoucher/photo-editor роли; product/brand/UX/graphic/video/editorial шум отсекается."
  },
  async collect() {
    const response = await fetch(feedUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`NoDesk RSS ${response.status}`);
    }

    return parseRssItems(await response.text())
      .map(noDeskRssItemToLead)
      .filter((lead): lead is RawLead => Boolean(lead));
  }
};
