import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type MajorPlayersJob = {
  title: string;
  dateLabel?: string;
  location?: string;
  contract?: string;
  salary?: string;
  body: string;
};

const sourceId = "majorplayers-photo-jobs";
const sourceUrl = "https://www.majorplayers.co/en/jobs";
const maxLeadAgeMs = 60 * 24 * 60 * 60 * 1000;
const minFetchIntervalMs = 30 * 60 * 1000;
let lastFetchAt = 0;

const titlePattern =
  /\b(?:photo\s+retoucher|digital\s+retoucher|image\s+retoucher|retoucher|photo\s+editor|image\s+editor|digital\s+imaging\s+artist)\b/i;
const supportingPattern =
  /\b(?:retouch(?:er|ing)?|photo\s+editing|image\s+editing|lightroom|capture\s+one|photoshop|colour\s+correction|color\s+correction|background\s+(?:cleanup|removal|clean-up)|e-?commerce\s+(?:photo|image)|product\s+(?:photo|image)|digital\s+imaging|post[-\s]?production)\b/i;
const noisePattern =
  /\b(?:photographer|videographer|video\s+editor|motion|animat|vfx|graphic\s+designer|visual\s+designer|brand\s+designer|product\s+designer|ui|ux|art\s+director|creative\s+director|account\s+manager|project\s+manager|marketing|content\s+executive|copywriter|producer)\b/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function textBetween(value: string, start: string, end: string): string | undefined {
  const startIndex = value.indexOf(start);

  if (startIndex === -1) {
    return undefined;
  }

  const contentStart = startIndex + start.length;
  const endIndex = value.indexOf(end, contentStart);
  return endIndex === -1 ? undefined : value.slice(contentStart, endIndex);
}

function parseDate(value?: string): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(`${value} 00:00:00 UTC`);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function stableId(job: MajorPlayersJob): string {
  return [job.title, job.dateLabel, job.location, job.contract].filter(Boolean).join("|").toLowerCase();
}

function salaryFromItem(item: string): string | undefined {
  const values = [...item.matchAll(/<div class="c-paragraph(?: [^"]*)?">([^<]*(?:\d{3,}[^<]*)?)<\/div>/g)]
    .map((match) => clean(match[1]))
    .filter((value) => /\d{3,}/.test(value));
  return values.length ? values.join(" ") : undefined;
}

function isRelevant(job: MajorPlayersJob): boolean {
  if (!titlePattern.test(job.title)) {
    return false;
  }

  if (noisePattern.test(job.title) && !/\bretoucher\b/i.test(job.title)) {
    return false;
  }

  return /\bretoucher\b/i.test(job.title) || supportingPattern.test(`${job.title}\n${job.body}`);
}

export function majorPlayersJobToLead(job: MajorPlayersJob): RawLead | undefined {
  const date = parseDate(job.dateLabel);

  if (!job.title || !isFresh(date.postedAt) || !isRelevant(job)) {
    return undefined;
  }

  const body = [
    job.body,
    job.location ? `Location: ${job.location}` : undefined,
    job.contract ? `Contract: ${job.contract}` : undefined,
    job.salary ? `Salary/rate: ${job.salary}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
  const lead: RawLead = {
    sourceId,
    externalId: stableId(job),
    title: job.title,
    body: body || job.title,
    url: sourceUrl,
    budget: job.salary,
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "majorplayers",
      postedAtKnown: date.known,
      dateLabel: job.dateLabel ?? null,
      location: job.location ?? null,
      contract: job.contract ?? null
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export function parseMajorPlayersJobs(html: string): MajorPlayersJob[] {
  const listStart = html.indexOf('fs-list-element="list"');
  const listEnd = html.indexOf('<div class="w-pagination-wrapper', listStart);
  const listHtml = listStart === -1 ? html : html.slice(listStart, listEnd > listStart ? listEnd : undefined);
  const chunks = listHtml.split('<div role="listitem" class="c-collection_item cc-jobs w-dyn-item">').slice(1);

  return chunks
    .map((chunk) => {
      const itemEnd = chunk.indexOf('<div role="listitem" class="c-collection_item cc-jobs w-dyn-item">');
      const item = itemEnd >= 0 ? chunk.slice(0, itemEnd) : chunk;
      const title = clean(textBetween(item, '<h2 class="c-text_xl">', "</h2>"));
      const dateLabel = clean(item.match(/<div class="c-paragraph">([A-Z][a-z]+ \d{1,2}, \d{4})<\/div>/)?.[1]);
      const location = clean(item.match(/fs-list-field="location" class="c-paragraph">([\s\S]*?)<\/div>/)?.[1]);
      const contract = clean(item.match(/fs-list-field="contract" class="c-paragraph">([\s\S]*?)<\/div>/)?.[1]);
      const body = clean(item.match(/class="c-paragraph cc-width_100 cc-job_description[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1]);

      return {
        title,
        dateLabel: dateLabel || undefined,
        location: location || undefined,
        contract: contract || undefined,
        salary: salaryFromItem(item),
        body
      };
    })
    .filter((job) => job.title);
}

export const majorPlayersConnector: LeadConnector = {
  source: {
    id: sourceId,
    title: "Major Players photo jobs",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Публичная Webflow jobs-страница Major Players с датами и строгим retouch/photo-editor фильтром",
    notes:
      "UK creative staffing слой без ключа. HTML содержит broad creative вакансии, поэтому импортируются только прямые Retoucher/Photo Editor/Image Editor роли; PM/account/marketing/photographer/video/design шум отсекается."
  },
  async collect() {
    if (Date.now() - lastFetchAt < minFetchIntervalMs) {
      return [];
    }

    const response = await fetch(sourceUrl, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "Mozilla/5.0 retouch-leads/0.1"
      }
    });

    if (!response.ok) {
      throw new Error(`Major Players ${response.status}`);
    }

    lastFetchAt = Date.now();
    return parseMajorPlayersJobs(await response.text())
      .map(majorPlayersJobToLead)
      .filter((lead): lead is RawLead => Boolean(lead));
  }
};
