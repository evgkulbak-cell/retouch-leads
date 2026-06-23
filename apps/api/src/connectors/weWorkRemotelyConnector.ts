import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import { parseRssItems } from "./rss.js";
import type { LeadConnector } from "./types.js";
import type { RssItem } from "./rss.js";

const feedUrl = "https://weworkremotely.com/categories/remote-design-jobs.rss";
const retoucherTitlePattern = /\b(?:photo|image|digital)?\s*retouch(?:er|ing)\b/i;
const photoEditorTitlePattern = /\b(?:photo|image)\s+editor\b/i;
const postProductionPattern =
  /\b(?:retouch(?:er|ing)?|photo\s+editing|image\s+editing|post[-\s]?production|photoshop|lightroom|capture\s+one|color\s+correction|colour\s+correction|background\s+removal|ecommerce\s+images?)\b/i;
const hardNoisePattern =
  /\b(?:video|motion|animator|ux|ui|product\s+designer|graphic\s+designer|visual\s+designer|brand\s+designer|web\s+designer|design\s+engineer|semiconductor|mechanical|software|editorial|copy\s+editor|content\s+editor|managing\s+editor|writer|newsletter|photographer)\b/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: string): string {
  const date = value ? new Date(value) : undefined;
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : new Date(0).toISOString();
}

function companyFromTitle(title: string): string | undefined {
  const [company] = title.split(":").map((part) => part.trim());
  return company && company !== title ? company : undefined;
}

function roleFromTitle(title: string): string {
  const [, ...rest] = title.split(":");
  return (rest.length > 0 ? rest.join(":") : title).replace(/\s+/g, " ").trim();
}

function isRelevant(title: string, body: string): boolean {
  const text = `${title}\n${body}`;

  if (hardNoisePattern.test(text)) {
    return false;
  }

  if (retoucherTitlePattern.test(title)) {
    return postProductionPattern.test(text);
  }

  return photoEditorTitlePattern.test(title) && postProductionPattern.test(text);
}

export function weWorkRemotelyRssItemToLead(item: RssItem): RawLead | undefined {
  const title = clean(item.title);
  const body = clean(item.description ?? item.title);

  if (!item.link || !isRelevant(title, body)) {
    return undefined;
  }

  return {
    sourceId: "weworkremotely-photo-jobs",
    externalId: item.guid ?? item.link,
    title: roleFromTitle(title),
    body,
    url: item.link,
    author: companyFromTitle(title),
    postedAt: parseDate(item.pubDate),
    languageHint: "en",
    metadata: {
      source: "we_work_remotely",
      postedAtKnown: Boolean(item.pubDate)
    }
  };
}

export const weWorkRemotelyConnector: LeadConnector = {
  source: {
    id: "weworkremotely-photo-jobs",
    title: "We Work Remotely photo jobs RSS",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичный We Work Remotely Design Jobs RSS с жестким фильтром photo retoucher/editor",
    notes:
      "Низкочастотный EN remote job-board слой. RSS широкий, поэтому импортируем только прямые photo/image retoucher/editor роли с post-production сигналами; UX/graphic/video/editorial/design-engineer шум отсекается."
  },
  async collect() {
    const response = await fetch(feedUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`We Work Remotely RSS ${response.status}`);
    }

    return parseRssItems(await response.text())
      .map(weWorkRemotelyRssItemToLead)
      .filter((lead): lead is RawLead => Boolean(lead));
  }
};
